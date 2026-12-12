import { useRef, useState, type ReactNode } from "react"
import { cn } from "@/lib/utils"

export type Drive = "ice" | "hev" | "ev"
export const DRIVE_LABEL: Record<Drive, string> = { ice: "燃油車", hev: "油電車", ev: "電動車" }

/** What a component is, how it works, and how to look after it. `topic` opens the AI explainer (and the knowledge map's 懂了 state). */
export type Part = { name: string; en: string; does: string; how: string; care: string; topic: string; fact?: string }

const BASE: Record<string, Part> = {
  engine: { name: "引擎", en: "Internal combustion engine", topic: "四行程循環",
    does: "把汽油燃燒的熱能變成轉動曲軸的動力。",
    how: "活塞在汽缸裡重複「進氣、壓縮、燃燒（動力）、排氣」四個行程：吸進空氣與燃油、壓縮後由火星塞點燃，爆發推動活塞往下，再由連桿把上下運動變成曲軸的旋轉。",
    care: "定期換機油與機油濾芯（約 5,000–10,000 公里），注意冷卻水與皮帶；儀表板引擎燈亮要盡快檢查。",
    fact: "一般汽油引擎只有約 30–40% 的燃料能量變成動力，其餘大多變成熱。" },
  turbo: { name: "渦輪增壓器", en: "Turbocharger", topic: "渦輪增壓",
    does: "利用排氣的能量，把更多空氣壓進引擎，讓小排氣量也有大馬力。",
    how: "排氣推動一側的渦輪葉片，同軸帶動另一側的壓縮葉輪，把進氣壓縮後送進引擎；空氣多了就能燒更多油、出更多力。",
    care: "熄火前別剛猛踩完就立刻熄火，讓機油循環冷卻渦輪；用對規格的機油。",
    fact: "渦輪轉速可以超過每分鐘 20 萬轉。" },
  intercooler: { name: "中冷器", en: "Intercooler", topic: "渦輪增壓",
    does: "把被渦輪壓縮後變熱的進氣冷卻下來。",
    how: "空氣被壓縮會升溫、變稀薄，中冷器像散熱器一樣讓進氣通過鰭片降溫，空氣密度變高，引擎更有力也較不容易爆震。",
    care: "注意前方進氣口不要被異物堵住；管路漏氣會讓動力明顯下降。" },
  radiator: { name: "散熱器與冷卻系統", en: "Radiator & cooling", topic: "冷卻系統",
    does: "把引擎產生的多餘熱量帶走，讓引擎維持在適當溫度。",
    how: "水泵讓冷卻液在引擎水道與車頭散熱器之間循環，散熱器的鰭片和風扇把熱量排到空氣中；節溫器控制冷卻液何時進散熱器。",
    care: "定期檢查冷卻液液位與顏色，約 2–4 年更換；水溫錶偏高就停車檢查，不要硬開。" },
  battery12v: { name: "12V 電瓶", en: "12V battery", topic: "汽車電系與電瓶",
    does: "發動時供電給啟動馬達，也供應車上的燈、電腦和音響。",
    how: "燃油車的電瓶在行駛中由發電機充電；油電與電動車則由高壓電池經 DC-DC 轉換器替它充電，負責開機與低壓電器。",
    care: "一般 2–3 年更換；發動變慢、燈變暗是老化徵兆。長時間不開車要注意電瓶沒電。" },
  transmission: { name: "變速箱", en: "Transmission", topic: "自排變速箱與扭力轉換器",
    does: "改變引擎轉速和車輪轉速之間的比例，起步有力、高速省油。",
    how: "引擎只在一段轉速範圍內有效率。低檔用大齒比把扭力放大幫助起步，高檔用小齒比讓高速時引擎轉速不必太高。自排用扭力轉換器與行星齒輪自動換檔，也有雙離合、CVT 等形式。",
    care: "依手冊更換變速箱油；換檔頓挫、打滑要盡快檢查。" },
  driveshaft: { name: "傳動軸", en: "Driveshaft", topic: "前驅後驅與四驅",
    does: "把變速箱的動力往後送到後輪（後驅或四驅車）。",
    how: "一根長的旋轉軸，兩端用萬向接頭連接，讓車身上下晃動時仍能傳遞動力。前驅車沒有這根長軸，動力直接由前軸半軸送到前輪。",
    care: "行駛中車底傳出規律震動或異音，可能是萬向接頭磨損。" },
  differential: { name: "差速器", en: "Differential", topic: "差速器",
    does: "讓同一軸上的左右輪在轉彎時可以用不同速度轉動。",
    how: "轉彎時外側輪走的距離比內側長，差速器裡的行星齒輪讓兩輪轉速可以不同，同時把動力分配給兩邊。限滑差速器則會限制轉速差，避免一輪打滑時動力全跑掉。",
    care: "依手冊更換差速器油（常被忽略）。" },
  exhaust: { name: "排氣系統與觸媒轉換器", en: "Exhaust & catalytic converter", topic: "排放控制與觸媒轉換器",
    does: "把廢氣引出車外，同時淨化有害物質、降低噪音。",
    how: "觸媒轉換器裡的鉑、鈀、銠讓一氧化碳、碳氫化合物和氮氧化物轉成二氧化碳、水和氮氣；消音器用腔室和隔板消減排氣的聲音。",
    care: "排氣聲突然變大可能是管路破損；觸媒堵塞會讓動力下降、油耗變高。" },
  fuelTank: { name: "油箱與燃油系統", en: "Fuel tank & fuel system", topic: "燃油噴射與點火",
    does: "儲存汽油，並把燃油送到引擎噴射。",
    how: "油箱裡的電動油泵把汽油加壓送到前方，噴油嘴依引擎電腦的指令，把精確份量的燃油噴進進氣道或直接噴進汽缸。",
    care: "不要每次都開到油量警示燈亮才加油，油泵靠汽油散熱；依手冊更換汽油濾芯。" },
  steering: { name: "轉向系統", en: "Steering", topic: "轉向系統",
    does: "把方向盤的轉動變成前輪的轉向。",
    how: "方向盤經轉向柱帶動齒輪齒條機構，把旋轉變成左右推拉，推動前輪轉向；現代車大多用電動輔助轉向（EPS）讓轉向更輕。",
    care: "方向盤抖動、回正不良或車子偏一邊，可能需要四輪定位或檢查轉向機構。" },
  brakes: { name: "煞車系統", en: "Brakes", topic: "煞車系統",
    does: "把車子的動能變成熱，讓車減速停下。",
    how: "踩煞車時，煞車油把壓力傳到卡鉗，卡鉗推動來令片夾住跟著車輪轉的碟盤，靠摩擦減速；ABS 在輪胎快鎖死時快速放開再夾，讓你在急煞時還能轉向。",
    care: "來令片磨到底會出現金屬摩擦聲；煞車油約 2 年更換（會吸水降低沸點）。" },
  suspension: { name: "懸吊系統", en: "Suspension", topic: "懸吊系統",
    does: "吸收路面顛簸，讓輪胎保持貼地，兼顧舒適和操控。",
    how: "彈簧承受車重並吸收衝擊，避震器（阻尼器）控制彈簧回彈的速度，避免車身一直彈跳；連桿決定車輪上下移動的軌跡。",
    care: "過彎側傾變大、過坎後持續彈跳、避震器漏油，都是該檢查的徵兆。" },
  tires: { name: "輪胎", en: "Tires", topic: "輪胎與抓地力",
    does: "車子和路面唯一的接觸點，所有加速、煞車、轉向都靠它。",
    how: "每個輪胎和地面接觸的面積只有大約一個手掌大。胎紋把水排開避免打滑，橡膠配方與胎壓決定抓地力和耐磨度。",
    care: "每月檢查胎壓；胎紋深度低於 1.6 mm 要更換；約 1 萬公里對調一次延長壽命。",
    fact: "胎壓不足會讓油耗變高、輪胎過熱，下雨天也更容易打滑。" },
  ecu: { name: "引擎電腦（ECU）", en: "Engine control unit", topic: "車載軟體與 OTA 更新",
    does: "讀取各種感測器，決定噴油量、點火時間和變速時機。",
    how: "ECU 每秒做上千次計算，根據油門、轉速、進氣量、含氧感知器等資料調整引擎；現代車有數十個電腦，用 CAN 匯流排互相溝通。",
    care: "引擎燈亮可以用 OBD-II 診斷器讀取故障碼，先知道問題再決定怎麼修。" },
  safety: { name: "車身結構與潰縮區", en: "Safety cell & crumple zones", topic: "被動安全與車身結構",
    does: "撞擊時保護乘員：前後吸收能量，乘員艙保持不變形。",
    how: "車頭與車尾設計成會有計畫地壓縮變形（潰縮區），把撞擊能量吸收掉；乘員艙用高強度鋼構成堅固的籠子，A、B、C 柱不讓空間被壓垮。",
    care: "事故後的車身修復要找有能力的廠，結構件修不好會影響下次撞擊的保護。" },
  airbag: { name: "安全氣囊與安全帶", en: "Airbags & seatbelts", topic: "被動安全與車身結構",
    does: "撞擊瞬間把人固定住，並用氣囊緩衝頭胸部的衝擊。",
    how: "感測器偵測到劇烈減速，安全帶預縮器在毫秒內把安全帶拉緊，氣囊用氣體發生器在約 30 毫秒內充滿；氣囊是設計來配合安全帶的。",
    care: "一定要繫安全帶；儀表 SRS 燈亮代表氣囊系統異常，要盡快檢查。" },
  adas: { name: "ADAS 感測器", en: "ADAS sensors", topic: "ADAS 駕駛輔助",
    does: "雷達與攝影機偵測前方車輛、車道線和行人，支援主動煞車、跟車與車道維持。",
    how: "前保桿後方的毫米波雷達測距測速、擋風玻璃上的攝影機辨識車道與物體，電腦整合資料後在需要時警示或自動煞車、轉向。",
    care: "保持感測器與擋風玻璃乾淨；更換擋風玻璃或撞到車頭後要重新校正。" },
}

const EV: Record<string, Part> = {
  pack: { name: "動力電池組", en: "Traction battery pack", topic: "鋰電池與電池管理",
    does: "儲存驅動車子的電能，相當於電動車的「油箱」。",
    how: "數千顆鋰電池芯組成模組，放在車底；電池管理系統（BMS）監控每顆電芯的電壓與溫度，控制充放電、保持溫度在適當範圍。",
    care: "日常充到 80–90% 比天天充滿對電池壽命較好；避免長時間停放在 0% 或 100%。",
    fact: "電池放在車底讓重心很低，這也是電動車通常很穩的原因。" },
  motorFront: { name: "前馬達與減速齒輪", en: "Front motor & reduction gear", topic: "電動馬達",
    does: "把電能變成轉動車輪的力量，四驅電動車前後各一顆。",
    how: "馬達靠磁場推動轉子旋轉，從零轉速就有最大扭力，所以起步很快；因為轉速範圍很寬，通常只要一組固定齒比的減速齒輪，不需要多段變速箱。",
    care: "馬達本身幾乎免保養；減速齒輪油依手冊檢查。" },
  motorRear: { name: "後馬達", en: "Rear motor", topic: "電動馬達",
    does: "驅動後輪；許多電動車的主要動力來自後馬達。",
    how: "和前馬達相同原理。雙馬達時電腦會即時分配前後的動力，兼顧效率和抓地力。",
    care: "幾乎免保養。" },
  inverter: { name: "逆變器", en: "Inverter", topic: "電動馬達",
    does: "把電池的直流電轉成控制馬達用的交流電。",
    how: "用功率半導體高速開關，產生頻率和大小都可調的交流電，藉此控制馬達的轉速與扭力；動能回收時則反過來把馬達發的電送回電池。",
    care: "屬於高壓系統，由專業技師處理。" },
  charger: { name: "車載充電器與充電口", en: "On-board charger & port", topic: "充電標準與快充",
    does: "把充電樁或家裡的交流電轉成直流電充進電池；直流快充則直接充進電池。",
    how: "交流慢充（例如 7–11 kW）經車上的充電器轉換；直流快充（50–350 kW）由充電站直接供應直流電，速度快很多，但電量越接近滿充速度越慢。",
    care: "台灣常見規格有 CCS1、CCS2 與 NACS（特斯拉），出門前確認充電站的接頭。" },
  hybridBattery: { name: "油電電池", en: "Hybrid battery", topic: "油電混合 HEV",
    does: "儲存動能回收與引擎多餘的電，在起步和低速時供馬達使用。",
    how: "容量比電動車小很多（約 1–2 kWh），不需要插電，由引擎和煞車回收充電；電腦會在引擎與馬達之間切換，讓引擎盡量在有效率的區間運轉。",
    care: "通常耐用很多年；保持電池散熱口（多在後座附近）不被擋住。" },
}

/** Each drive type's components, with text that differs by drive type. */
export const PARTS: Record<Drive, Record<string, Part>> = {
  ice: { ...BASE },
  hev: {
    ...Object.fromEntries(Object.entries(BASE).filter(([k]) => !["turbo", "intercooler", "driveshaft", "differential"].includes(k))),
    transmission: { ...BASE.transmission, name: "動力分配裝置（e-CVT）", en: "Power-split device (e-CVT)", topic: "油電混合 HEV",
      does: "結合引擎與兩顆馬達的動力，自動決定用電、用油或兩者一起。",
      how: "行星齒輪組把引擎、發電機和驅動馬達連在一起：低速時只用馬達，加速時引擎與馬達一起出力，減速時馬達變成發電機回收能量。沒有傳統的換檔。",
      care: "依手冊更換齒輪油，其餘幾乎免保養。" },
    brakes: { ...BASE.brakes, name: "煞車與動能回收", topic: "動能回收",
      how: "輕踩煞車時先由馬達發電減速（動能回收），電存進油電電池；需要更大的減速力時才用傳統的卡鉗與碟盤。所以來令片通常比燃油車耐用。" },
    inverter: EV.inverter, hybridBattery: EV.hybridBattery,
  },
  ev: {
    ...Object.fromEntries(Object.entries(BASE).filter(([k]) => !["engine", "turbo", "intercooler", "transmission", "driveshaft", "differential", "exhaust", "fuelTank"].includes(k))),
    radiator: { ...BASE.radiator, name: "熱管理系統", en: "Thermal management", topic: "鋰電池與電池管理",
      does: "控制電池、馬達和車室的溫度。",
      how: "電池在 20–40°C 左右效率最好、壽命最長。冷卻液迴路與熱泵在夏天替電池和馬達散熱，冬天則把熱回收來加熱電池和車室，熱泵能減少暖氣對續航的影響。",
      care: "快充前導航到充電站，車子會先把電池調到適合快充的溫度。" },
    ecu: { ...BASE.ecu, name: "整車控制器（VCU）", en: "Vehicle control unit",
      does: "協調電池、馬達、煞車回收和車上所有電腦。",
      how: "整車控制器依油門、車速、電池狀態決定馬達的出力和回收強度；很多電動車能透過 OTA 無線更新軟體，改善續航或增加功能。" },
    brakes: { ...BASE.brakes, name: "煞車與動能回收", topic: "動能回收",
      how: "放開油門或輕踩煞車時，馬達反轉成發電機，把動能變回電存進電池並同時減速；很多電動車可以「單踏板」駕駛。傳統的卡鉗和碟盤只在急煞時才大量使用。",
      care: "因為很少用到機械煞車，碟盤容易生鏽；偶爾用力煞幾次讓表面保持乾淨。" },
    pack: EV.pack, motorFront: EV.motorFront, motorRear: EV.motorRear, inverter: EV.inverter, charger: EV.charger,
  },
}

/* ── the drawing: a sedan from the side, front to the left (viewBox 1200×520) ── */
const BODY = "M70 420 L60 362 L74 330 L112 290 L430 250 L568 150 L800 145 L968 232 L1082 248 L1122 298 L1126 382 L1110 420 L987 420 A82 82 0 0 0 823 420 L347 420 A82 82 0 0 0 183 420 Z"
const GLASS = "M458 252 L570 162 L796 157 L930 236 L930 252 Z"

function Shapes({ id, drive }: { id: string; drive: Drive }) {
  switch (id) {
    case "tires":
      return (<>{[265, 905].map((x) => <g key={x}><circle cx={x} cy={400} r={68} /><circle cx={x} cy={400} r={46} className="inner" /></g>)}</>)
    case "brakes":
      return (<>{[265, 905].map((x) => <g key={x}><circle cx={x} cy={400} r={30} /><path d={`M${x + 18} ${372} A34 34 0 0 1 ${x + 32} ${392} L${x + 22} ${396} A24 24 0 0 0 ${x + 13} ${381} Z`} /></g>)}</>)
    case "suspension":
      return (<><polyline points="905,262 920,272 890,282 920,292 890,302 920,312 890,322 905,330" /><rect x={898} y={330} width={14} height={30} rx={3} />
        <polyline points="265,330 280,322 250,314 280,306 250,298 265,290" /><line x1={265} y1={330} x2={330} y2={400} /></>)
    case "engine":
      return drive === "hev"
        ? (<><rect x={160} y={286} width={140} height={66} rx={8} />{[185, 215, 245, 275].map((x) => <line key={x} x1={x} y1={290} x2={x} y2={346} className="inner" />)}</>)
        : (<><rect x={150} y={286} width={175} height={72} rx={8} /><rect x={160} y={276} width={150} height={14} rx={4} />{[180, 215, 250, 285].map((x) => <circle key={x} cx={x} cy={322} r={12} className="inner" />)}</>)
    case "turbo":
      return (<><circle cx={346} cy={352} r={18} /><path d="M346 334 A18 18 0 0 1 364 352" className="inner" /></>)
    case "intercooler":
      return <rect x={98} y={404} width={78} height={14} rx={3} />
    case "radiator":
      return (<><rect x={84} y={296} width={18} height={100} rx={3} />{[310, 330, 350, 370, 390].map((y) => <line key={y} x1={86} y1={y} x2={100} y2={y} className="inner" />)}</>)
    case "battery12v":
      return (<><rect x={112} y={262} width={46} height={26} rx={3} /><rect x={118} y={256} width={8} height={6} /><rect x={144} y={256} width={8} height={6} /></>)
    case "transmission":
      return drive === "hev"
        ? (<><path d="M300 300 L390 312 L390 370 L300 372 Z" /><circle cx={345} cy={336} r={16} className="inner" /></>)
        : <path d="M325 318 L438 340 L438 380 L325 384 Z" />
    case "driveshaft":
      return <rect x={438} y={384} width={420} height={9} rx={4} />
    case "differential":
      return <circle cx={905} cy={400} r={20} />
    case "exhaust":
      return (<><path d="M300 360 Q330 400 452 412" className="pipe" /><rect x={452} y={404} width={72} height={18} rx={6} /><path d="M524 414 L960 414" className="pipe" />
        <ellipse cx={1018} cy={414} rx={56} ry={13} /><path d="M1074 414 L1118 412" className="pipe" /></>)
    case "fuelTank":
      return drive === "hev" ? <rect x={840} y={346} width={64} height={34} rx={8} /> : <rect x={700} y={378} width={122} height={30} rx={8} />
    case "steering":
      return (<><ellipse cx={510} cy={268} rx={9} ry={34} transform="rotate(-28 510 268)" /><line x1={508} y1={286} x2={318} y2={392} className="pipe" /><rect x={226} y={388} width={92} height={8} rx={3} /></>)
    case "ecu":
      return <rect x={400} y={262} width={34} height={22} rx={3} />
    case "safety":
      return (<><path d="M458 252 L570 162 M690 158 L690 410 M796 157 L930 236" className="pipe" />
        <path d="M70 420 L60 362 L74 330 L112 290 L140 288 L140 420 Z" className="zone" /><path d="M1060 250 L1082 248 L1122 298 L1126 382 L1110 420 L1060 420 Z" className="zone" /></>)
    case "airbag":
      return (<><circle cx={500} cy={262} r={20} /><path d="M610 205 L660 205 L668 380 L604 380 Z" className="inner" /><line x1={658} y1={210} x2={612} y2={330} /></>)
    case "adas":
      return (<><rect x={56} y={362} width={14} height={22} rx={3} /><rect x={552} y={170} width={22} height={12} rx={3} /></>)
    case "pack":
      return (<><rect x={300} y={392} width={540} height={28} rx={6} />{Array.from({ length: 11 }, (_, i) => <line key={i} x1={345 + i * 45} y1={394} x2={345 + i * 45} y2={418} className="inner" />)}</>)
    case "motorFront":
      return (<><rect x={200} y={300} width={112} height={56} rx={10} /><circle cx={256} cy={328} r={18} className="inner" /></>)
    case "motorRear":
      return (<><rect x={826} y={352} width={72} height={44} rx={9} /><circle cx={862} cy={374} r={14} className="inner" /></>)
    case "inverter":
      return drive === "hev" ? <rect x={300} y={268} width={62} height={26} rx={4} /> : <rect x={318} y={300} width={62} height={30} rx={4} />
    case "charger":
      return (<><rect x={958} y={300} width={64} height={30} rx={4} /><circle cx={1092} cy={292} r={9} /><line x1={1022} y1={312} x2={1084} y2={294} className="pipe" /></>)
    case "hybridBattery":
      return (<><rect x={712} y={360} width={110} height={34} rx={6} />{[740, 768, 796].map((x) => <line key={x} x1={x} y1={362} x2={x} y2={392} className="inner" />)}</>)
  }
  return null
}

// draw order: big background parts first, small ones on top (they win the hover)
const ORDER = ["tires", "safety", "pack", "brakes", "suspension", "exhaust", "driveshaft", "differential", "fuelTank", "hybridBattery",
  "engine", "motorFront", "motorRear", "transmission", "turbo", "intercooler", "radiator", "battery12v", "inverter", "charger", "steering",
  "airbag", "ecu", "adas"]

export function CarXray({ drive, selected, onSelect }: { drive: Drive; selected: string | null; onSelect: (id: string | null, pin: boolean) => void }) {
  const parts = PARTS[drive]
  const [hover, setHover] = useState<string | null>(null)
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const box = useRef<HTMLDivElement>(null)
  const ids = ORDER.filter((id) => parts[id])
  const focus = hover ?? selected

  let chip: ReactNode = null
  if (hover) chip = (
    <div className="pointer-events-none absolute z-10 border border-[rgb(255_210_120/0.6)] bg-[rgb(6_16_32/0.94)] px-2.5 py-1 shadow-[0_0_16px_-4px_rgb(255_210_120/0.8)]"
      style={{ left: Math.min(pos.x + 14, (box.current?.clientWidth ?? 600) - 180), top: pos.y + 12 }}>
      <span className="block text-[13px] font-semibold text-white">{parts[hover].name}</span>
      <span className="block text-[11px] text-[rgb(219_232_255/0.55)]">{parts[hover].en}</span>
    </div>
  )

  return (
    <div ref={box} className="relative" onMouseMove={(e) => {
      const r = box.current?.getBoundingClientRect()
      if (r) setPos({ x: e.clientX - r.left, y: e.clientY - r.top })
    }}>
      <svg viewBox="30 118 1120 372" className={cn("car-xray w-full", focus && "has-focus")} role="img" aria-label={`${DRIVE_LABEL[drive]}透視圖`}>
        <defs>
          <linearGradient id="xray-scan" x1="0" x2="1">
            <stop offset="0" stopColor="rgb(94 203 255)" stopOpacity="0" />
            <stop offset="0.5" stopColor="rgb(94 203 255)" stopOpacity="0.18" />
            <stop offset="1" stopColor="rgb(94 203 255)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1={20} y1={470} x2={1180} y2={470} className="car-ground" />
        <path d={BODY} className="car-body" />
        <path d={GLASS} className="car-glass" />
        <line x1={690} y1={158} x2={690} y2={410} className="car-seam" />
        <path d="M78 326 L112 292 L150 290 L136 322 Z" className="car-lamp" />
        <path d="M1094 262 L1118 296 L1120 326 L1100 322 Z" className="car-lamp rear" />
        <path d="M462 246 L492 236 L500 252 L470 258 Z" className="car-glass" />
        <line x1={600} y1={300} x2={628} y2={300} className="car-handle" />
        <line x1={760} y1={300} x2={788} y2={300} className="car-handle" />
        <path d="M60 362 L120 366 M1126 382 L1060 384" className="car-seam" />
        <path d="M458 252 L458 410" className="car-seam" />
        {ids.map((id) => (
          <g key={`${drive}-${id}`} className={cn("car-part", focus === id && "on")}
            onMouseEnter={() => { setHover(id); onSelect(id, false) }}
            onMouseLeave={() => { setHover(null); onSelect(null, false) }}
            onClick={() => onSelect(id, true)}>
            <title>{parts[id].name}</title>
            <Shapes id={id} drive={drive} />
          </g>
        ))}
        <rect x={0} y={120} width={140} height={330} fill="url(#xray-scan)" className="car-scan" pointerEvents="none" />
      </svg>
      {chip}
    </div>
  )
}
