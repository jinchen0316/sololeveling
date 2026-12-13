// Rule tables for the web version, taken from game.py / vit.py / levelup.py (the desktop version).
// The web version has no diary or notes, so 智力 is trained by the 「學習」 log instead of written characters.
import type { Job, ShopItem } from "@/lib/api"

export const JOBS: Job[] = [
  {"id": "sage", "name": "賢者", "stats": ["智力", "感知"], "desc": "以知識為武器。讀得多、想得深。"},
  {"id": "fighter", "name": "武鬥家", "stats": ["力量", "體力"], "desc": "鍛鍊肉體，身體就是最好的裝備。"},
  {"id": "chrono", "name": "時術師", "stats": ["敏捷", "智力"], "desc": "掌控時間與心智，專注就是魔法。"},
  {"id": "artificer", "name": "創造者", "stats": ["魔力", "智力"], "desc": "把想法鍛造成作品。"},
  {"id": "bard", "name": "吟遊詩人", "stats": ["魅力", "魔力"], "desc": "以語言與故事連結人群。"},
  {"id": "wanderer", "name": "旅人", "stats": ["精神", "感知"], "desc": "走過的地方都成為見識。"},
]
export const JOB_LEVEL = 10, JOB_STREAK = 3, JOB_BONUS = 0.2

export type SkillDef = { id: string; name: string; stat: string; need: number; effect: string; value: number; desc: string }
export const SKILLS: SkillDef[] = [
  {"id": "flow", "name": "心流", "stat": "敏捷", "need": 20, "effect": "mult", "value": 0.15, "desc": "敏捷經驗 +15%"},
  {"id": "iron", "name": "鋼鐵之軀", "stat": "力量", "need": 20, "effect": "cap_str", "value": 120, "desc": "運動經驗上限 90 → 120"},
  {"id": "rhythm", "name": "規律作息", "stat": "體力", "need": 20, "effect": "sleep_bonus", "value": 10, "desc": "睡足時體力經驗 +10"},
  {"id": "memory", "name": "博聞強記", "stat": "智力", "need": 20, "effect": "mult", "value": 0.1, "desc": "智力經驗 +10%"},
  {"id": "insight", "name": "遠行者", "stat": "精神", "need": 20, "effect": "mult", "value": 0.1, "desc": "精神（旅遊）經驗 +10%"},
  {"id": "hawkeye", "name": "鷹眼", "stat": "感知", "need": 20, "effect": "cap_per", "value": 90, "desc": "新聞經驗上限 60 → 90"},
  {"id": "muse", "name": "靈感湧現", "stat": "魔力", "need": 20, "effect": "mult", "value": 0.1, "desc": "魔力經驗 +10%"},
  {"id": "silver", "name": "銀舌", "stat": "魅力", "need": 20, "effect": "mult", "value": 0.1, "desc": "魅力經驗 +10%"},
  {"id": "haggle", "name": "議價", "stat": "魅力", "need": 35, "effect": "discount", "value": 0.1, "desc": "商店價格 -10%"},
  {"id": "deep", "name": "深度專注", "stat": "敏捷", "need": 40, "effect": "mult", "value": 0.15, "desc": "敏捷經驗再 +15%"},
  {"id": "stamina", "name": "無盡體力", "stat": "體力", "need": 40, "effect": "mult", "value": 0.15, "desc": "體力經驗 +15%"},
  {"id": "polymath", "name": "博學", "stat": "智力", "need": 40, "effect": "mult", "value": 0.15, "desc": "智力經驗再 +15%"},
]

export const SYSTEM_ITEMS: ShopItem[] = [
  {"id": "shield", "name": "連續護符", "price": 300, "kind": "consumable", "desc": "錯過每日任務時自動消耗，保住連續天數並免除懲罰"},
  {"id": "xp_boost", "name": "經驗藥水", "price": 500, "kind": "consumable", "desc": "使用當天所有經驗值 ×1.5"},
]
export const COLLECTIBLES: ShopItem[] = [
  {"id": "car-sedan", "name": "都會房車", "price": 200, "kind": "collectible", "cat": "car", "model": "sedan", "rarity": "N", "desc": "每天通勤的好夥伴，什麼路都能開。"},
  {"id": "car-taxi", "name": "黃色計程車", "price": 250, "kind": "collectible", "cat": "car", "model": "taxi", "rarity": "N", "desc": "城市裡最熟悉的身影。"},
  {"id": "car-van", "name": "露營廂型車", "price": 350, "kind": "collectible", "cat": "car", "model": "van", "rarity": "N", "desc": "後座放平，就是一趟說走就走的旅行。"},
  {"id": "car-hatchback-sports", "name": "熱血掀背", "price": 450, "kind": "collectible", "cat": "car", "model": "hatchback-sports", "rarity": "R", "desc": "小車身、大樂趣，山路上的常勝軍。"},
  {"id": "car-suv", "name": "越野休旅", "price": 500, "kind": "collectible", "cat": "car", "model": "suv", "rarity": "R", "desc": "高底盤、四輪驅動，週末往山裡跑。"},
  {"id": "car-police", "name": "巡邏警車", "price": 650, "kind": "collectible", "cat": "car", "model": "police", "rarity": "R", "desc": "加裝警示燈與強化底盤的執勤車。"},
  {"id": "car-ambulance", "name": "救護車", "price": 700, "kind": "collectible", "cat": "car", "model": "ambulance", "rarity": "R", "desc": "分秒必爭的白色守護者。"},
  {"id": "car-sedan-sports", "name": "運動轎跑", "price": 900, "kind": "collectible", "cat": "car", "model": "sedan-sports", "rarity": "SR", "desc": "四門的舒適、跑車的心臟。"},
  {"id": "car-firetruck", "name": "消防車", "price": 1000, "kind": "collectible", "cat": "car", "model": "firetruck", "rarity": "SR", "desc": "雲梯、水帶與一身紅。"},
  {"id": "car-suv-luxury", "name": "豪華休旅", "price": 1300, "kind": "collectible", "cat": "car", "model": "suv-luxury", "rarity": "SR", "desc": "安靜、寬敞、什麼都有。"},
  {"id": "car-race", "name": "賽車", "price": 1800, "kind": "collectible", "cat": "car", "model": "race", "rarity": "SSR", "desc": "為了每一個彎道的十分之一秒。"},
  {"id": "car-race-future", "name": "未來概念賽車", "price": 2600, "kind": "collectible", "cat": "car", "model": "race-future", "rarity": "SSR", "desc": "還沒上市的夢想。"},
  {"id": "drink-sauvignon", "name": "白蘇維濃", "price": 250, "kind": "collectible", "cat": "drink", "model": "sauvignon", "rarity": "N", "desc": "青草、葡萄柚與清爽的酸度。"},
  {"id": "drink-gin", "name": "倫敦琴酒", "price": 300, "kind": "collectible", "cat": "drink", "model": "gin", "rarity": "N", "desc": "杜松子的松香，調酒的基底。"},
  {"id": "drink-riesling", "name": "麗絲玲", "price": 320, "kind": "collectible", "cat": "drink", "model": "riesling", "rarity": "N", "desc": "高瘦的長笛瓶，蜂蜜、白花與礦石。"},
  {"id": "drink-bordeaux", "name": "波爾多紅酒", "price": 400, "kind": "collectible", "cat": "drink", "model": "bordeaux", "rarity": "R", "desc": "卡本內與梅洛的經典調配，黑醋栗與雪松。"},
  {"id": "drink-sake", "name": "純米大吟釀", "price": 450, "kind": "collectible", "cat": "drink", "model": "sake", "rarity": "R", "desc": "一升瓶裡的米香與吟釀香。"},
  {"id": "drink-tequila", "name": "陳年龍舌蘭", "price": 500, "kind": "collectible", "cat": "drink", "model": "tequila", "rarity": "R", "desc": "藍色龍舌蘭與橡木桶的焦糖。"},
  {"id": "drink-burgundy", "name": "勃艮第黑皮諾", "price": 650, "kind": "collectible", "cat": "drink", "model": "burgundy", "rarity": "SR", "desc": "櫻桃、蘑菇與森林地表。"},
  {"id": "drink-port", "name": "陳年波特酒", "price": 700, "kind": "collectible", "cat": "drink", "model": "port", "rarity": "SR", "desc": "加烈的甜美，飯後一小杯。"},
  {"id": "drink-champagne", "name": "年份香檳", "price": 900, "kind": "collectible", "cat": "drink", "model": "champagne", "rarity": "SR", "desc": "細緻綿密的氣泡，慶祝的時刻。"},
  {"id": "drink-whisky", "name": "單一麥芽威士忌", "price": 1100, "kind": "collectible", "cat": "drink", "model": "whisky", "rarity": "SSR", "desc": "雪莉桶的果乾與泥煤的煙燻。"},
  {"id": "drink-kaoliang", "name": "陳年高粱", "price": 1200, "kind": "collectible", "cat": "drink", "model": "kaoliang", "rarity": "SSR", "desc": "金門的風土，58 度的純粹。"},
  {"id": "drink-cognac", "name": "XO 干邑", "price": 2400, "kind": "collectible", "cat": "drink", "model": "cognac", "rarity": "SSR", "desc": "數十年的橡木桶陳年，水晶瓶裡的琥珀。"},
]
export const DEFAULT_REWARDS: ShopItem[] = [
  {"id": "r-episode", "name": "看一集喜歡的劇", "price": 150, "kind": "reward", "desc": "自訂獎勵"},
  {"id": "r-book", "name": "買一本想讀的書", "price": 800, "kind": "reward", "desc": "自訂獎勵"},
  {"id": "r-rest", "name": "一整天的休息日", "price": 1500, "kind": "reward", "desc": "自訂獎勵"},
]

export type GateTemplate = { tid: string; monster: string; lore: string; rank: string; metric: string; target: number; days: number }
export const GATE_TEMPLATES: GateTemplate[] = [
  {"tid": "procrastinator", "monster": "拖延魔", "lore": "躲在「等一下再做」裡的影子，專吃你的時間。", "rank": "D", "metric": "focus", "target": 300, "days": 7},
  {"tid": "blankpage", "monster": "空白頁幽靈", "lore": "只要你不下筆，它就永遠存在。", "rank": "C", "metric": "creation", "target": 300, "days": 7},
  {"tid": "golem", "monster": "惰性石像", "lore": "身體越久不動，它就長得越大。", "rank": "D", "metric": "exercise", "target": 150, "days": 7},
  {"tid": "fog", "monster": "遺忘之霧", "lore": "學過卻沒消化的，都會被它吞掉。", "rank": "C", "metric": "study", "target": 300, "days": 7},
  {"tid": "locust", "monster": "雜訊蝗群", "lore": "資訊太多卻沒有消化，就會被它淹沒。", "rank": "E", "metric": "news", "target": 7, "days": 7},
  {"tid": "nightmare", "monster": "失眠夢魘", "lore": "夜越深，它越強。", "rank": "D", "metric": "sleep", "target": 5, "days": 7},
  {"tid": "island", "monster": "孤島巨蛇", "lore": "把你圍在自己的世界裡，讓你忘了別人。", "rank": "E", "metric": "social", "target": 3, "days": 7},
  {"tid": "mirror", "monster": "迷心鏡", "lore": "不往內充實自己，就會被鏡中的自己取代。", "rank": "E", "metric": "study", "target": 120, "days": 7},
  {"tid": "tower", "monster": "沉默之塔", "lore": "攀上塔頂，才能用另一種語言說話。", "rank": "B", "metric": "language", "target": 300, "days": 14},
]
export const GATE_REWARD: Record<string, [number, number]> = {"E": [80, 100], "D": [150, 200], "C": [250, 350], "B": [400, 600], "A": [700, 1000], "S": [1200, 2000]} // xp, gold
export const QUEST_GOLD = 10, CLEAR_GOLD = 50, LEVEL_GOLD = 100, PENALTY_GOLD = 30, POINTS_PER_LEVEL = 3
export const DAILY_CLEAR_XP = 100
export const RANKS: [number, string][] = [[1, "E"], [10, "D"], [20, "C"], [35, "B"], [50, "A"], [70, "S"]]

// ---------- 體質 ----------
export const GROUPS: Record<string, [string, "front" | "back" | "both"]> = {"chest": ["胸", "front"], "shoulders": ["肩", "both"], "biceps": ["二頭", "front"], "triceps": ["三頭", "back"], "forearms": ["前臂", "front"], "core": ["核心", "front"], "traps": ["斜方", "back"], "lats": ["背闊", "back"], "lower_back": ["下背", "back"], "glutes": ["臀", "back"], "quads": ["股四頭", "front"], "hamstrings": ["腿後", "back"], "calves": ["小腿", "back"], "adductors": ["內收", "both"]}
/** name fragments (Chinese or English) → muscle weights */
export const EXERCISES: Record<string, Record<string, number>> = {
  "羅馬尼亞硬舉": {"hamstrings": 1, "glutes": 0.7, "lower_back": 0.5},
  "rdl": {"hamstrings": 1, "glutes": 0.7, "lower_back": 0.5},
  "硬舉": {"hamstrings": 1, "glutes": 1, "lower_back": 1, "traps": 0.5, "forearms": 0.4, "lats": 0.3},
  "deadlift": {"hamstrings": 1, "glutes": 1, "lower_back": 1, "traps": 0.5, "forearms": 0.4, "lats": 0.3},
  "相撲硬舉": {"adductors": 1, "glutes": 0.8, "hamstrings": 0.6, "quads": 0.4, "lower_back": 0.5},
  "sumo": {"adductors": 1, "glutes": 0.8, "hamstrings": 0.6, "quads": 0.4, "lower_back": 0.5},
  "內收": {"adductors": 1},
  "adductor": {"adductors": 1},
  "哥本哈根": {"adductors": 1, "core": 0.5},
  "前蹲": {"quads": 1, "glutes": 0.6, "core": 0.4},
  "深蹲": {"quads": 1, "glutes": 0.8, "hamstrings": 0.4, "lower_back": 0.3, "adductors": 0.3},
  "squat": {"quads": 1, "glutes": 0.8, "hamstrings": 0.4, "lower_back": 0.3, "adductors": 0.3},
  "腿推": {"quads": 1, "glutes": 0.5},
  "leg press": {"quads": 1, "glutes": 0.5},
  "弓箭步": {"quads": 1, "glutes": 0.8, "hamstrings": 0.3},
  "lunge": {"quads": 1, "glutes": 0.8, "hamstrings": 0.3},
  "保加利亞": {"quads": 1, "glutes": 0.8},
  "臀推": {"glutes": 1, "hamstrings": 0.4},
  "hip thrust": {"glutes": 1, "hamstrings": 0.4},
  "腿彎舉": {"hamstrings": 1},
  "leg curl": {"hamstrings": 1},
  "腿伸展": {"quads": 1},
  "leg extension": {"quads": 1},
  "提踵": {"calves": 1},
  "calf": {"calves": 1},
  "上斜臥推": {"chest": 1, "shoulders": 0.6, "triceps": 0.5},
  "臥推": {"chest": 1, "shoulders": 0.5, "triceps": 0.6},
  "bench": {"chest": 1, "shoulders": 0.5, "triceps": 0.6},
  "飛鳥": {"chest": 1, "shoulders": 0.2},
  "夾胸": {"chest": 1},
  "伏地挺身": {"chest": 1, "triceps": 0.5, "shoulders": 0.4, "core": 0.3},
  "push-up": {"chest": 1, "triceps": 0.5, "shoulders": 0.4, "core": 0.3},
  "pushup": {"chest": 1, "triceps": 0.5, "shoulders": 0.4, "core": 0.3},
  "雙槓": {"chest": 0.7, "triceps": 1, "shoulders": 0.4},
  "dip": {"chest": 0.7, "triceps": 1, "shoulders": 0.4},
  "引體向上": {"lats": 1, "biceps": 0.6, "forearms": 0.4, "traps": 0.3},
  "pull-up": {"lats": 1, "biceps": 0.6, "forearms": 0.4, "traps": 0.3},
  "pullup": {"lats": 1, "biceps": 0.6, "forearms": 0.4, "traps": 0.3},
  "下拉": {"lats": 1, "biceps": 0.4},
  "pulldown": {"lats": 1, "biceps": 0.4},
  "划船": {"lats": 1, "traps": 0.6, "biceps": 0.4, "shoulders": 0.3},
  "row": {"lats": 1, "traps": 0.6, "biceps": 0.4, "shoulders": 0.3},
  "肩推": {"shoulders": 1, "triceps": 0.5, "traps": 0.3},
  "推舉": {"shoulders": 1, "triceps": 0.5, "traps": 0.3},
  "overhead press": {"shoulders": 1, "triceps": 0.5, "traps": 0.3},
  "側平舉": {"shoulders": 1},
  "lateral raise": {"shoulders": 1},
  "面拉": {"shoulders": 0.8, "traps": 0.6},
  "face pull": {"shoulders": 0.8, "traps": 0.6},
  "聳肩": {"traps": 1},
  "shrug": {"traps": 1},
  "彎舉": {"biceps": 1, "forearms": 0.4},
  "curl": {"biceps": 1, "forearms": 0.4},
  "三頭": {"triceps": 1},
  "下壓": {"triceps": 1},
  "triceps": {"triceps": 1},
  "握力": {"forearms": 1},
  "棒式": {"core": 1},
  "plank": {"core": 1},
  "捲腹": {"core": 1},
  "仰臥起坐": {"core": 1},
  "crunch": {"core": 1},
  "舉腿": {"core": 1},
  "跑步": {"quads": 0.3, "calves": 0.4, "hamstrings": 0.2},
  "慢跑": {"quads": 0.3, "calves": 0.4, "hamstrings": 0.2},
  "run": {"quads": 0.3, "calves": 0.4, "hamstrings": 0.2},
  "騎車": {"quads": 0.4, "calves": 0.2},
  "單車": {"quads": 0.4, "calves": 0.2},
  "飛輪": {"quads": 0.4, "calves": 0.2},
  "游泳": {"lats": 0.4, "shoulders": 0.4, "core": 0.2},
  "跳繩": {"calves": 0.5},
  "爬山": {"quads": 0.5, "glutes": 0.4, "calves": 0.4},
  "健行": {"quads": 0.5, "glutes": 0.4, "calves": 0.4},
  "爬樓梯": {"quads": 0.5, "glutes": 0.5, "calves": 0.4},
  "瑜伽": {"core": 0.3},
  "皮拉提斯": {"core": 0.6},
}
export const CARDIO = ["跑", "run", "騎", "車", "游泳", "跳繩", "爬", "健行", "走路", "散步", "有氧", "飛輪", "划船機", "橢圓"]
export const ACTIVITY: [number, string][] = [[1.2, "久坐，幾乎不運動"], [1.375, "每週運動 1–3 天"], [1.55, "每週運動 3–5 天"], [1.725, "每週運動 6–7 天"], [1.9, "體力勞動或一天兩練"]]
export const GOALS: Record<string, [string, number, number]> = {"cut": ["減脂", 0.85, 2.0], "maintain": ["維持", 1.0, 1.6], "bulk": ["增肌", 1.1, 1.8]} // label, kcal factor, protein g/kg
