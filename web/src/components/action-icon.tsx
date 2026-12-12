import {
  CalendarDotsIcon,
  EnvelopeSimpleIcon,
  FileArrowDownIcon,
  FileArrowUpIcon,
  FirstAidKitIcon,
  GlobeSimpleIcon,
  LightningIcon,
  LinkSimpleIcon,
  MapTrifoldIcon,
  NotePencilIcon,
  TrayIcon,
  UsersThreeIcon,
  type Icon,
} from "@phosphor-icons/react"

const ICONS: Record<string, Icon> = {
  inbox: TrayIcon,
  health: FirstAidKitIcon,
  link: LinkSimpleIcon,
  web: GlobeSimpleIcon,
  daily: CalendarDotsIcon,
  map: MapTrifoldIcon,
  mail: EnvelopeSimpleIcon,
  meeting: UsersThreeIcon,
  import: FileArrowDownIcon,
  publish: FileArrowUpIcon,
  draft: NotePencilIcon,
}

export function ActionIcon({ name, className }: { name: string; className?: string }) {
  const Glyph = ICONS[name] ?? LightningIcon
  return <Glyph className={className} />
}
