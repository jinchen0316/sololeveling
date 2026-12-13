"""手機連線: let a phone use the dashboard, at home or away, behind an access token.

Requests from this computer (127.0.0.1 / ::1) pass untouched. Anyone else needs the token: opening
http://<LAN IP>:8765/?token=… once sets a cookie (valid a year) and strips the token from the address.
Without it, pages get 401 and websockets are closed. The token lives in data/access_token.txt;
resetting it signs every phone out.

Two ways in:
- Same Wi-Fi: start with `start-dashboard.ps1 -Lan` (host 0.0.0.0).
- Anywhere: `tailscale serve --bg 8765` publishes the dashboard to the user's own Tailscale devices.
  It proxies from 127.0.0.1, so a request with forwarding headers is never treated as this computer.
"""

import json
import secrets
import shutil
import socket
import subprocess
import sys
from http.cookies import SimpleCookie
from pathlib import Path
from urllib.parse import parse_qs, urlencode

FILE = Path(__file__).parent / "data" / "access_token.txt"
COOKIE = "va_token"
LOCAL = {"127.0.0.1", "::1", "localhost"}
FORWARDED = {"x-forwarded-for", "x-forwarded-host", "forwarded", "tailscale-user-login"}
TAILSCALE = shutil.which("tailscale") or r"C:\Program Files\Tailscale\tailscale.exe"


def token() -> str:
    try:
        t = FILE.read_text(encoding="utf-8").strip()
        if t:
            return t
    except FileNotFoundError:
        pass
    return reset()


def reset() -> str:
    FILE.parent.mkdir(parents=True, exist_ok=True)
    t = secrets.token_urlsafe(18)
    FILE.write_text(t, encoding="utf-8")
    return t


def lan_ips() -> list[str]:
    ips = set()
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ips.add(info[4][0])
    except OSError:
        pass
    try:  # the address used for outbound traffic is the most likely LAN address
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        ips.add(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    private = [ip for ip in ips if ip.startswith(("192.168.", "10.")) or (ip.startswith("172.") and 16 <= int(ip.split(".")[1]) <= 31)]
    return sorted(private) or sorted(ip for ip in ips if not ip.startswith("127."))


def listening_on_lan() -> bool:
    """True when uvicorn was started with --host 0.0.0.0 (see start-dashboard.ps1 -Lan)."""
    args = sys.argv
    if "--host" not in args[:-1]:
        return False
    return args[args.index("--host") + 1] in ("0.0.0.0", "::")


def serve_urls(config: dict, port: int) -> list[str]:
    """Addresses in a `tailscale serve status --json` config that lead to this dashboard."""
    targets = {f"http://127.0.0.1:{port}", f"http://localhost:{port}"}
    urls = []
    for host, web in (config.get("Web") or {}).items():
        root = ((web or {}).get("Handlers") or {}).get("/") or {}
        if (root.get("Proxy") or "").rstrip("/") not in targets:
            continue
        name, _, p = host.rpartition(":")
        https = ((config.get("TCP") or {}).get(p) or {}).get("HTTPS", False)
        default = "443" if https else "80"
        urls.append(f"{'https' if https else 'http'}://{name}{'' if p == default else ':' + p}")
    return urls


def tailnet_urls(port: int) -> list[str]:
    try:
        r = subprocess.run([TAILSCALE, "serve", "status", "--json"], capture_output=True, timeout=5,
                           creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        return serve_urls(json.loads(r.stdout or b"{}"), port) if r.returncode == 0 else []
    except (OSError, subprocess.SubprocessError, ValueError):  # not installed, not running, signed out
        return []


def status(port: int = 8765) -> dict:
    lan, tailnet = listening_on_lan(), tailnet_urls(port)
    bases = tailnet + ([f"http://{ip}:{port}" for ip in lan_ips()] if lan else [])
    query = urlencode({"token": token()})
    return {"lan": lan, "tailnet": bool(tailnet), "urls": [f"{b}/?{query}" for b in bases]}


class Guard:
    """ASGI middleware covering both HTTP requests and websockets."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] not in ("http", "websocket"):
            return await self.app(scope, receive, send)
        client = (scope.get("client") or ("", 0))[0]
        headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope.get("headers") or []}
        if client in LOCAL and not FORWARDED & headers.keys():
            return await self.app(scope, receive, send)
        jar = SimpleCookie()
        try:
            jar.load(headers.get("cookie", ""))
        except Exception:  # noqa: BLE001 — a malformed cookie header just means "no cookie"
            pass
        t = token()
        have = jar.get(COOKIE)
        if have and secrets.compare_digest(have.value, t):
            return await self.app(scope, receive, send)
        query = parse_qs((scope.get("query_string") or b"").decode("latin-1"))
        given = (query.get("token") or [""])[0]
        if scope["type"] == "http" and given and secrets.compare_digest(given, t):
            rest = {k: v for k, v in query.items() if k != "token"}
            location = (scope.get("path") or "/") + (f"?{urlencode(rest, doseq=True)}" if rest else "")
            await send({"type": "http.response.start", "status": 303, "headers": [
                (b"location", location.encode()),
                (b"set-cookie", f"{COOKIE}={t}; Max-Age=31536000; Path=/; HttpOnly; SameSite=Lax".encode()),
            ]})
            return await send({"type": "http.response.body", "body": b""})
        if scope["type"] == "websocket":
            return await send({"type": "websocket.close", "code": 4401})
        body = ("<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"
                "<body style='background:#07101f;color:#dbe8ff;font-family:sans-serif;padding:2rem;line-height:1.7'>"
                "<h3>需要授權</h3><p>請在電腦上打開 Vault Agent → 上方的「手機連線」，用手機掃描 QR code。</p></body>").encode()
        await send({"type": "http.response.start", "status": 401, "headers": [(b"content-type", b"text/html; charset=utf-8")]})
        await send({"type": "http.response.body", "body": body})
