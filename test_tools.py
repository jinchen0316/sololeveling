"""Quick smoke test: call each tool directly against the vault."""
import server

print(server.search_notes("知識庫"))
print("----")
print(server.read_note("歡迎使用"))
print("----")
print(server.get_graph("AI 知識庫系統"))
print("----")
print(server.vault_health())
print("----")
print(server.list_tags())
