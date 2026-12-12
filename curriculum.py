"""書庫 知識地圖: a university-level prerequisite map for math, physics, chemistry, and biology.

Each line is  領域 | 主題 | 程度 | 先備主題（逗號分隔，可跨學科）.
The topic names double as concept names, so clicking a node opens the same concept explainer as
硬知識 and shares its 「懂了」 state. Resources are well-known free courses and books per area.
"""

import hardknow

FIELDS = {
    "數學": """
基礎|集合與邏輯|大一|
基礎|證明方法|大一|集合與邏輯
微積分|極限與連續|大一|
微積分|微分|大一|極限與連續
微積分|積分|大一|微分
微積分|數列與級數|大一|極限與連續,積分
微積分|多變數微積分|大一|微分,積分,向量與矩陣
微積分|向量微積分|大二|多變數微積分
線性代數|向量與矩陣|大一|
線性代數|線性方程組與高斯消去|大一|向量與矩陣
線性代數|行列式|大一|向量與矩陣
線性代數|向量空間與線性映射|大一|線性方程組與高斯消去,證明方法
線性代數|特徵值與特徵向量|大一|向量空間與線性映射,行列式
線性代數|內積空間與正交|大二|向量空間與線性映射
線性代數|對角化與 Jordan 標準形|大二|特徵值與特徵向量
線性代數|奇異值分解|大二|內積空間與正交,特徵值與特徵向量
線性代數|張量與多重線性代數|大三|內積空間與正交
分析|實數系與完備性|大二|證明方法
分析|數列收斂與 Cauchy 數列|大二|實數系與完備性
分析|度量空間與拓樸基礎|大二|數列收斂與 Cauchy 數列
分析|連續性與均勻連續|大二|度量空間與拓樸基礎
分析|函數序列與均勻收斂|大二|連續性與均勻連續,數列與級數
分析|Riemann 積分的嚴格理論|大二|連續性與均勻連續,積分
分析|測度論與 Lebesgue 積分|大三|Riemann 積分的嚴格理論,度量空間與拓樸基礎
分析|複變函數|大三|向量微積分,數列收斂與 Cauchy 數列
分析|Fourier 分析|大三|函數序列與均勻收斂,內積空間與正交
分析|泛函分析|研究所|測度論與 Lebesgue 積分,內積空間與正交
代數|整數與同餘|大一|證明方法
代數|群論基礎|大二|整數與同餘
代數|子群、陪集與 Lagrange 定理|大二|群論基礎
代數|群同態與商群|大二|子群、陪集與 Lagrange 定理
代數|群作用與 Sylow 定理|大三|群同態與商群
代數|環與理想|大二|群同態與商群
代數|多項式環與因式分解|大三|環與理想
代數|體與域擴張|大三|多項式環與因式分解,向量空間與線性映射
代數|Galois 理論|大三|體與域擴張,群作用與 Sylow 定理
代數|模論|研究所|環與理想,向量空間與線性映射
機率與統計|組合計數|大一|集合與邏輯
機率與統計|機率公理與條件機率|大一|組合計數
機率與統計|隨機變數與分布|大一|機率公理與條件機率,積分
機率與統計|期望值與變異數|大一|隨機變數與分布
機率與統計|多維隨機變數與共變異數|大二|期望值與變異數,多變數微積分
機率與統計|大數法則與中央極限定理|大二|多維隨機變數與共變異數,數列與級數
機率與統計|抽樣分布|大二|大數法則與中央極限定理
機率與統計|點估計與最大概似估計|大二|抽樣分布,微分
機率與統計|信賴區間|大二|抽樣分布
機率與統計|假設檢定|大二|信賴區間
機率與統計|線性迴歸|大二|假設檢定,內積空間與正交
機率與統計|貝氏統計|大三|點估計與最大概似估計
機率與統計|馬可夫鏈|大三|期望值與變異數,特徵值與特徵向量
機率與統計|測度論機率|研究所|測度論與 Lebesgue 積分,大數法則與中央極限定理
微分方程|常微分方程|大二|積分,線性方程組與高斯消去
微分方程|線性常微分方程組|大二|常微分方程,特徵值與特徵向量
微分方程|偏微分方程|大三|向量微積分,Fourier 分析
""",
    "物理": """
古典力學|運動學|大一|微分
古典力學|牛頓運動定律|大一|運動學
古典力學|功與能量|大一|牛頓運動定律,積分
古典力學|動量與碰撞|大一|牛頓運動定律
古典力學|轉動與角動量|大一|動量與碰撞,向量與矩陣
古典力學|振動與簡諧運動|大一|牛頓運動定律,常微分方程
古典力學|萬有引力與軌道|大一|轉動與角動量
古典力學|拉格朗日力學|大二|功與能量,多變數微積分
古典力學|漢密爾頓力學|大二|拉格朗日力學
古典力學|剛體動力學|大二|轉動與角動量,特徵值與特徵向量
電磁學|靜電場與庫侖定律|大一|向量與矩陣,積分
電磁學|高斯定律|大一|靜電場與庫侖定律,向量微積分
電磁學|電位與電容|大一|靜電場與庫侖定律
電磁學|電流與電路|大一|電位與電容
電磁學|靜磁場與安培定律|大一|電流與電路,向量微積分
電磁學|電磁感應|大一|靜磁場與安培定律
電磁學|馬克士威方程組|大二|高斯定律,電磁感應
電磁學|電磁波|大二|馬克士威方程組,偏微分方程
電磁學|介質中的電磁場|大三|馬克士威方程組
波動與光學|波動方程|大一|振動與簡諧運動,偏微分方程
波動與光學|干涉與繞射|大一|波動方程
波動與光學|幾何光學|大一|
熱與統計|溫度與熱平衡|大一|
熱與統計|熱力學第一定律|大一|功與能量,溫度與熱平衡
熱與統計|熵與熱力學第二定律|大一|熱力學第一定律
熱與統計|自由能與熱力學勢|大二|熵與熱力學第二定律
熱與統計|氣體動力論|大二|熱力學第一定律,隨機變數與分布
熱與統計|統計力學與配分函數|大三|熵與熱力學第二定律,機率公理與條件機率
熱與統計|量子統計|大三|統計力學與配分函數,薛丁格方程
現代物理|狹義相對論|大一|運動學
現代物理|光電效應與波粒二象性|大一|電磁波
現代物理|廣義相對論|研究所|狹義相對論,張量與多重線性代數
量子力學|薛丁格方程|大二|光電效應與波粒二象性,偏微分方程,複變函數
量子力學|一維量子系統|大二|薛丁格方程
量子力學|量子力學的線性代數結構|大二|薛丁格方程,內積空間與正交
量子力學|角動量與自旋|大三|量子力學的線性代數結構,轉動與角動量
量子力學|氫原子|大三|角動量與自旋
量子力學|微擾理論|大三|量子力學的線性代數結構
量子力學|全同粒子|大三|角動量與自旋
量子力學|量子場論入門|研究所|微擾理論,狹義相對論,漢密爾頓力學
凝態物理|晶體結構|大三|向量與矩陣
凝態物理|能帶理論與布洛赫定理|大三|一維量子系統,晶體結構,Fourier 分析
凝態物理|半導體物理|大三|能帶理論與布洛赫定理,量子統計
凝態物理|超導|研究所|能帶理論與布洛赫定理,量子統計
""",
    "化學": """
普通化學|原子結構與週期表|大一|
普通化學|化學鍵與分子形狀|大一|原子結構與週期表
普通化學|化學計量|大一|
普通化學|氣體定律|大一|化學計量
普通化學|化學平衡|大一|化學計量
普通化學|酸鹼化學|大一|化學平衡
普通化學|氧化還原與電化學|大一|化學平衡
普通化學|化學動力學入門|大一|化學計量,微分
普通化學|熱化學|大一|熱力學第一定律
物理化學|化學熱力學|大二|熱化學,熵與熱力學第二定律,多變數微積分
物理化學|相平衡與溶液|大二|化學熱力學
物理化學|反應動力學與機制|大二|化學動力學入門,常微分方程
物理化學|量子化學|大三|薛丁格方程,化學鍵與分子形狀
物理化學|分子軌域理論|大三|量子化學
物理化學|光譜學|大三|量子化學,電磁波
物理化學|統計熱力學|大三|化學熱力學,統計力學與配分函數
有機化學|有機分子結構與命名|大二|化學鍵與分子形狀
有機化學|立體化學|大二|有機分子結構與命名
有機化學|取代與脫去反應|大二|立體化學,酸鹼化學
有機化學|加成反應|大二|有機分子結構與命名
有機化學|芳香族化學|大二|加成反應
有機化學|羰基化學|大二|取代與脫去反應
有機化學|有機光譜鑑定|大二|有機分子結構與命名,光譜學
有機化學|有機合成策略|大三|羰基化學,芳香族化學
無機化學|配位化學|大三|化學鍵與分子形狀,氧化還原與電化學
無機化學|晶體場與配位場理論|大三|配位化學,分子軌域理論
無機化學|固態化學|大三|晶體結構,化學鍵與分子形狀
無機化學|群論在化學的應用|大三|群論基礎,分子軌域理論
分析化學|定量分析與誤差|大一|化學計量,信賴區間
分析化學|層析與分離|大二|相平衡與溶液
分析化學|質譜|大二|有機分子結構與命名
分析化學|儀器分析|大三|光譜學
生物化學|胺基酸與蛋白質結構|大二|有機分子結構與命名,酸鹼化學
生物化學|酵素動力學|大二|胺基酸與蛋白質結構,反應動力學與機制
生物化學|醣類與脂質|大二|有機分子結構與命名
生物化學|核酸結構|大二|有機分子結構與命名
生物化學|代謝與生物能量學|大二|酵素動力學,化學熱力學,醣類與脂質
""",
    "生物": """
細胞生物學|細胞結構與胞器|大一|
細胞生物學|生物膜與運輸|大一|細胞結構與胞器,醣類與脂質
細胞生物學|細胞週期與分裂|大一|細胞結構與胞器
細胞生物學|細胞骨架與運動|大二|細胞結構與胞器
細胞生物學|細胞訊號傳遞|大二|生物膜與運輸,胺基酸與蛋白質結構
細胞生物學|細胞凋亡|大二|細胞訊號傳遞
分子生物學|中心法則|大一|核酸結構
分子生物學|DNA 複製與修復|大二|中心法則
分子生物學|轉錄與 RNA 加工|大二|中心法則
分子生物學|轉譯與蛋白質摺疊|大二|轉錄與 RNA 加工,胺基酸與蛋白質結構
分子生物學|基因表現調控|大二|轉錄與 RNA 加工
分子生物學|表觀遺傳學|大三|基因表現調控
分子生物學|分子生物技術|大三|DNA 複製與修復
遺傳學|孟德爾遺傳|大一|機率公理與條件機率
遺傳學|減數分裂與連鎖|大一|細胞週期與分裂,孟德爾遺傳
遺傳學|族群遺傳學|大二|孟德爾遺傳,隨機變數與分布
遺傳學|數量遺傳學|大三|族群遺傳學,線性迴歸
遺傳學|基因體學|大三|分子生物技術,族群遺傳學
演化|天擇與適應|大一|孟德爾遺傳
演化|演化機制|大二|天擇與適應,族群遺傳學
演化|物種形成|大二|演化機制
演化|系統發生學|大三|物種形成,基因體學
生理學|循環與呼吸生理|大二|細胞結構與胞器
生理學|神經元與動作電位|大二|生物膜與運輸,電位與電容
生理學|突觸傳遞|大二|神經元與動作電位
生理學|肌肉收縮|大二|細胞骨架與運動,神經元與動作電位
生理學|內分泌系統|大二|細胞訊號傳遞
生理學|免疫系統|大二|細胞訊號傳遞,基因表現調控
生態學|族群生態與成長模型|大二|常微分方程
生態學|群落與物種交互作用|大二|族群生態與成長模型
生態學|生態系能量流與物質循環|大二|代謝與生物能量學
神經科學|神經迴路與系統|大三|突觸傳遞
神經科學|學習與記憶的機制|大三|神經迴路與系統
神經科學|計算神經科學|研究所|神經迴路與系統,常微分方程,隨機變數與分布
微生物學|微生物學基礎|大二|細胞結構與胞器
微生物學|病毒學|大三|微生物學基礎,中心法則
""",
}

RESOURCES = {  # area → well-known free courses / books
    "基礎": ["MIT OCW 6.042J Mathematics for Computer Science", "Book of Proof（Richard Hammack，免費線上版）"],
    "微積分": ["MIT OCW 18.01 / 18.02（單變數／多變數微積分）", "OpenStax Calculus Vol. 1–3", "3Blue1Brown《微積分的本質》"],
    "線性代數": ["MIT OCW 18.06 Linear Algebra（Gilbert Strang）", "3Blue1Brown《線性代數的本質》", "Axler《Linear Algebra Done Right》（作者提供免費版）"],
    "分析": ["MIT OCW 18.100A Real Analysis", "MIT OCW 18.04 Complex Variables"],
    "代數": ["MIT OCW 18.701 / 18.702 Algebra I、II", "Judson《Abstract Algebra: Theory and Applications》（開放教材）"],
    "機率與統計": ["MIT OCW 18.05 Introduction to Probability and Statistics", "MIT OCW 18.650 Statistics for Applications", "OpenStax Introductory Statistics"],
    "微分方程": ["MIT OCW 18.03 Differential Equations", "Paul's Online Math Notes（Differential Equations）"],
    "古典力學": ["MIT OCW 8.01 Classical Mechanics", "OpenStax University Physics Vol. 1", "David Tong《Classical Dynamics》講義"],
    "電磁學": ["MIT OCW 8.02 Electricity and Magnetism", "OpenStax University Physics Vol. 2", "David Tong《Electromagnetism》講義"],
    "波動與光學": ["MIT OCW 8.03 Vibrations and Waves", "OpenStax University Physics Vol. 3"],
    "熱與統計": ["MIT OCW 8.333 Statistical Mechanics I", "David Tong《Statistical Physics》講義"],
    "現代物理": ["OpenStax University Physics Vol. 3（現代物理）", "David Tong《General Relativity》講義"],
    "量子力學": ["MIT OCW 8.04 / 8.05 Quantum Physics I、II", "David Tong《Quantum Mechanics》講義", "The Feynman Lectures on Physics Vol. III（官方免費線上版）"],
    "凝態物理": ["David Tong《Solid State Physics》講義", "MIT OCW 8.231 Physics of Solids I"],
    "普通化學": ["OpenStax Chemistry 2e", "MIT OCW 5.111 Principles of Chemical Science"],
    "物理化學": ["MIT OCW 5.60 Thermodynamics & Kinetics", "MIT OCW 5.61 Physical Chemistry（量子）", "LibreTexts Physical & Theoretical Chemistry"],
    "有機化學": ["OpenStax Organic Chemistry", "MIT OCW 5.12 Organic Chemistry I"],
    "無機化學": ["LibreTexts Inorganic Chemistry", "MIT OCW 5.03 Principles of Inorganic Chemistry I"],
    "分析化學": ["LibreTexts Analytical Chemistry（David Harvey《Analytical Chemistry 2.1》）"],
    "生物化學": ["MIT OCW 7.05 General Biochemistry", "LibreTexts Biochemistry（Kevin Ahern 等）"],
    "細胞生物學": ["OpenStax Biology 2e", "MIT OCW 7.06 Cell Biology"],
    "分子生物學": ["MIT OCW 7.28 Molecular Biology", "OpenStax Biology 2e（第 14–17 章）"],
    "遺傳學": ["MIT OCW 7.03 Genetics", "OpenStax Biology 2e（遺傳）"],
    "演化": ["OpenStax Biology 2e（演化）", "Understanding Evolution（UC Berkeley 免費網站）"],
    "生理學": ["OpenStax Anatomy and Physiology 2e"],
    "生態學": ["OpenStax Biology 2e（生態）", "MIT OCW 1.018J Ecology I"],
    "神經科學": ["MIT OCW 9.01 Introduction to Neuroscience", "Neuroscience Online（UTHealth 免費教科書）"],
    "微生物學": ["OpenStax Microbiology"],
}


def _domain(domain: str):
    """science (書庫), car (車庫), drink (酒窖) → (fields, resources, levels)."""
    if domain == "car":
        import curriculum_hobby as h
        return h.CAR_FIELDS, h.CAR_RESOURCES, ["入門", "進階", "專家"]
    if domain == "drink":
        import curriculum_hobby as h
        return h.DRINK_FIELDS, h.DRINK_RESOURCES, ["入門", "進階", "專家"]
    return FIELDS, RESOURCES, ["大一", "大二", "大三", "研究所"]


def topics(domain: str = "science") -> list[dict]:
    fields_, _, _ = _domain(domain)
    out, seen = [], set()
    for field, block in fields_.items():
        for line in block.strip().splitlines():
            area, name, level, pre = (x.strip() for x in line.split("|"))
            out.append({"id": name, "field": field, "area": area, "level": level,
                        "prereqs": [p.strip() for p in pre.split(",") if p.strip()]})
            seen.add(name)
    for t in out:  # every prerequisite must be a topic somewhere on the map
        missing = [p for p in t["prereqs"] if p not in seen]
        if missing:
            raise ValueError(f"{t['id']} 的先備不在地圖上：{missing}")
    return out


def view(domain: str = "science") -> dict:
    fields_, resources, levels = _domain(domain)
    ts = topics(domain)
    c = hardknow.concepts()
    known = {k for k, v in c.items() if v.get("known")}
    explained = {k for k, v in c.items() if v.get("one_line")}
    by = {t["id"]: t for t in ts}
    unlocks: dict[str, list[str]] = {t["id"]: [] for t in ts}
    for t in ts:
        for p in t["prereqs"]:
            unlocks[p].append(t["id"])
    for t in ts:
        k = hardknow._key(t["id"])
        t["known"] = k in known
        t["explained"] = k in explained
        t["unlocks"] = unlocks[t["id"]]
    for t in ts:
        t["ready"] = not t["known"] and all(by[p]["known"] for p in t["prereqs"])
    fields = []
    for f in fields_:
        mine = [t for t in ts if t["field"] == f]
        areas = list(dict.fromkeys(t["area"] for t in mine))
        fields.append({"name": f, "areas": areas, "total": len(mine), "known": sum(t["known"] for t in mine),
                       "ready": [t["id"] for t in mine if t["ready"]][:8]})
    return {"topics": ts, "fields": fields, "resources": resources, "levels": levels}
