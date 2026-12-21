# Domain Radar · 领域监测雷达

[![CI](https://github.com/WuYun-Fudan/domain-radar/actions/workflows/ci.yml/badge.svg)](https://github.com/WuYun-Fudan/domain-radar/actions/workflows/ci.yml)
[![每周雷达](https://github.com/WuYun-Fudan/domain-radar/actions/workflows/radar.yml/badge.svg)](https://github.com/WuYun-Fudan/domain-radar/actions/workflows/radar.yml)
![license](https://img.shields.io/badge/license-MIT-blue)
![node](https://img.shields.io/badge/node-%3E%3D20-brightgreen)

把「某个研究领域的进展」自动化成一份每周翻一眼的静态报告：从 6 个公开数据源采集，做统计与对照，输出纯静态 HTML（零运行时依赖，可离线打开）。

> 示例输出（固定样例数据，非真实采集）：[docs/demo/index.html](docs/demo/index.html)

## 它解决什么

盯一个领域通常要看四件事：**量在怎么变**（发文节奏）、**东西发在哪**（期刊/机构/国家）、**离临床还有多远**（临床试验期相与启动节奏）、**谁在研究什么**（主题与关键词）。

这个项目把它们固化成流水线：每周取一次数、算一次、生成一页。价值不在于「又多一个数据看板」，而在于**口径固定、可回溯、可复现**——每个数字都能说清怎么来的，以及它不适用于什么结论。

## 特性

- **零依赖**：只用 Node 内置模块，没有 node_modules，`npm start` 直接跑。
- **纯静态产物**：报告是自包含 HTML + 内联 SVG，可离线查看，可直接丢到 GitHub Pages。
- **口径显式**：每个指标都标注统计窗口、统计字段（入库日或出版日）、分母，图表注脚写明算法。
- **失败可见**：单源失败不中断整轮，但会记录状态并在报告里降级标注；关键源失败时进程以非零码退出，定时任务能感知。
- **可追溯**：每周快照落盘为 `data/snapshots/<ISO周>.json`，可用 `--from` 离线重渲染。
- **可补采**：`--week 2026-W50` 可重新采集历史上某一周，补上漏跑的数据。

## 三种用法

### 方式一：不用装任何东西，让它每周自己在云端跑（推荐）

适合「我只想每周收到一份自己领域的报告」。全程在浏览器里点，不需要本地环境：

1. 点右上角 **Fork**，复制到你自己的账号下。
2. 仓库 **Settings → Secrets and variables → Actions**，新建两个 secret：
   - `OPENALEX_API_KEY`（[openalex.org](https://openalex.org) 免费注册即得，不配会共用出口 IP 的每日额度）
   - `CONTACT_EMAIL`（你的邮箱，写入 User-Agent；NCBI/SEC 都要求真实联系方式）
3. 仓库 **Settings → Pages → Source** 选 **GitHub Actions**。
4. 改 `config.json` 里的 `domain` 与 `queries`（或本地跑一次 `npm run setup` 向导），提交。
5. 到 **Actions** 页签点一次 **Run workflow** 试跑，之后每周一 08:00（北京时间）自动更新，网址形如：

```
https://<你的用户名>.github.io/domain-radar/
```

> 本项目的线上示例（含真实每周数据）：https://wuyun-fudan.github.io/domain-radar/
```

周趋势之所以能累积，是因为工作流会把 `data/history.json` 提交回仓库；其余运行时数据不入库。

### 方式二：本地跑一次，看自己的领域

要求 Node.js >= 20（只用内置模块，没有依赖）。

```bash
git clone https://github.com/WuYun-Fudan/domain-radar.git
cd domain-radar
cp .env.example .env        # 填 OPENALEX_API_KEY 与 CONTACT_EMAIL
npm run setup               # 交互式配置：领域名 + 检索词，顺带检查体量是否合适
npm start                   # → report/index.html
```

`npm run setup` 会问你领域名和几个英文检索词，自动拼好 PubMed / OpenAlex / ClinicalTrials / SEC / arXiv 各自的检索式，并联网告诉你「上周命中多少篇、这个量级合不合适」（推荐区间：每周 20–500 篇）。

跑不动或者结果空的时候先跑体检：

```bash
npm run doctor
```

它会逐项检查 Node 版本、密钥、以及四个主要数据源是否可达，直接告诉你卡在哪。

### 方式三：挂在自己的服务器上

```cron
0 0 * * 1  cd /path/to/domain-radar && node radar.mjs >> radar.log 2>&1
```

关键源失败时进程返回非零码，可直接接告警。

## 密钥

`.env`（已在 .gitignore 中）可配置三项：

| 变量 | 作用 | 是否必需 |
|---|---|---|
| `OPENALEX_API_KEY` | OpenAlex 免费 key。不配则共用出口 IP 的每日额度，极易耗尽（HTTP 429） | 强烈建议 |
| `CONTACT_EMAIL` | 写入 User-Agent。NCBI 与 SEC 都要求真实联系方式；未配置时 SEC 源会被跳过 | 建议 |
| `NCBI_API_KEY` | 把 PubMed 限速从 3 次/秒提到 10 次/秒 | 可选 |

## 命令行

```bash
node radar.mjs                                        # 默认：上一个完整自然周
node radar.mjs --week 2026-W50                        # 采集指定周（补采）
node radar.mjs --from data/snapshots/2026-W51.json     # 不联网，用快照重渲染
node radar.mjs --out docs/demo                        # 指定输出目录
node radar.mjs --sources pubmed,openalex              # 只跑部分数据源
node radar.mjs --allow-partial                        # 关键源失败也以 0 退出
```

退出码：`0` 成功；`1` 关键数据源失败（报告仍会生成）；`2` 运行异常。

## 配置

`config.json` 决定测哪个领域：

```json
{
  "domain": "药物靶点发现",
  "startYear": 1980,
  "weeklyMetric": "edat",
  "criticalSources": ["pubmed", "openalex", "clinicaltrials"],
  "enableGdelt": false,
  "queries": {
    "pubmed": "(\"drug target\"[tiab] OR ...)",
    "openalex": "\"drug target\"|\"...\"",
    "ctgov": "\"drug target\" OR ..."
  }
}
```

换领域只改 `domain` 与 `queries`，不需要动代码。`criticalSources` 里的源失败会让进程以非零码退出。若想开启 GDELT，把 `enableGdelt` 设为 `true`（见「已知限制」）。

**换领域不用手动清数据**：运行时会比对 `data/history.json` 里记录的领域名与检索式指纹，不一致就把旧历史归档到 `data/archive/`（带时间戳），本周起重新累积；缓存同样按指纹隔离，不会读到上一个领域的年度数字。否则两条不同领域的曲线会被拼成一条假趋势。

## 哪些领域适用

数据源是按「生物医药 + 产业」这一族设计的，换到别的学科要按需关掉不适用的源：

| 领域类型 | 建议 |
|---|---|
| 药靶、器械、生物制品等以临床试验推进的 | 全部启用（默认） |
| 方法学 / 工具类（空间转录组、质谱、CRISPR 工具） | 关掉 `clinicaltrials`：这类领域极少登记试验 |
| 非生物医学（材料、算法、农业、社科） | 关掉 `clinicaltrials` 与 `sec`；PubMed / OpenAlex / arXiv 视学科而定 |

```json
"sources": { "clinicaltrials": false, "sec": false }
```

关掉之后：相关 KPI、期相图、牵头方、试验表格都不再渲染，采集阶段也不再发请求，采集状态表会标「已停用」。

**关于期相**：Phase 只对**干预性**临床试验有意义，观察性研究、队列研究本身不标期相。所以即便领域有试验，期相图的分母也取「全部相关试验」而不是「期相之和」——图注会写明有多少项标注了期相，其余未标注的不计入条形，避免出现「IV期占 100%」这种假结论。
## 数据源与口径

| 数据源 | 取什么 | 关键参数 | 说明 |
|---|---|---|---|
| PubMed E-utilities | 周新入库文献数、年度发文量、本周文献清单 | edat（周）与 pdat（年） | 核心源 |
| OpenAlex | 全库分组统计（期刊/主题/关键词/机构/国家） | group_by + meta.count | 全库占比的分母取自 meta.count |
| ClinicalTrials.gov v2 | 相关试验总数、期相分布、本周启动 | AREA[BriefTitle] OR AREA[InterventionName] | 只匹配标题与干预名，避免全字段命中全库 41% 的噪声 |
| EuropePMC | 同窗口收录数 | FIRST_PDATE | 交叉校验 PubMed |
| SEC EDGAR | 上市公司披露提及数 | 全文检索 | 需要 CONTACT_EMAIL，否则跳过 |
| arXiv | 方法类新预印本 | all:短语 + 提交时间倒序 | 可选源 |
| GDELT | 新闻热度与样本 | timelinevol / artlist | 默认关闭：官方限制 1 请求/5 秒且频繁 429 |

## 统计口径（重要）

这是项目里最容易出错、也最值得写清楚的部分。以下每一条都对应一次真实踩坑：

**1. 周度增量用入库日（edat），不用出版日（pdat）。**
期刊的月度合刊会把整期文章的出版日统一写成当月 1 日，于是「含月首的那一周」数量突增 3–4 倍。实测同一检索式连续 12 周：pdat 周序列的变异系数 **65%**，edat 只有 **10%**。用 pdat 画周度新增，画出来的其实是日历，不是研究热度。

**2. 周标签取「统计窗口所在周」，不是「运行日所在周」。**
周一 08:00 运行，统计的是上周一到上周日。曾经把它标成运行日那一周，结果每份周报都错位一周，历史里永远缺一周。

**3. 环比的对象必须是上一周，不能是自己。**
先把当周数据写进历史、再取历史最后一条做基准，等于自己比自己：环比恒为 1×、新晋关键词恒为空。现在历史写入与环比计算严格分离，并用 metricsVersion 隔开不同口径的周。

**4. 占比的分母要写明。**
「Cancer Research 占 36%」和「占全库 3.06%」是两句话。所有占比图接收 base 参数：分母为全库命中数时注脚标「占比分母 N（全库命中）」，退化为 TopN 之和时明确标注。

**5. 同比只对完整年份计算。**
当年尚未结束，直接与上一整年比会低估增速。未完结年份标记 partial，不出增速结论。

**6. 关键词要剔除检索式本身的词。**
检索式里有 therapeutic target，若不剔除，关键词榜首永远是它——那是循环论证，不是发现。

**7. 双源趋势图左右刻度各自独立。**
PubMed 与 OpenAlex 覆盖范围与量级不同（OpenAlex 2000 年前仅占 1.0%），同轴会把一条线压平。双轴只解决可视化，**不要跨线比较高低**。

## 输出

```
report/index.html              累计视图（长期趋势 + 本周）
report/weekly/2026-W51.html    当周周报
data/history.json              按周累积的最小快照（周趋势与累计分布的数据源）
data/snapshots/2026-W51.json   完整采集结果，用于离线重渲染
data/cache/                    年度序列缓存（历史年份不变，只刷新当年）
data/last-run.json             最近一次运行的状态与失败项
data/archive/                  换领域时归档的旧历史
```

## 已知限制

- **收录滞后**：窗口末端的文献仍在入库，最新一两周数字会偏低。建议按「上一个完整周」运行，不要统计当天。
- **PubMed 近年计数跳变**：实测该检索式 2024 到 2025 年计数增长约 44%，可能包含收录与标引政策变化，年度趋势仅作参考。
- **临床试验单周波动**：StartDate 同样存在月首批量登记，个别周明显偏高，看 4 周均线更稳。
- **OpenAlex 免费额度**：无 key 时按出口 IP 共享每日额度，耗尽即全源 429。项目会如实降级并在报告里标注，不会伪造数据。
- **GDELT**：公共接口限流极严，默认关闭；开启后仍可能整轮失败，属预期。
- **关键词为标题分词**：不是受控词表，长尾噪声需要人工判断。

## 目录结构

```
radar.mjs                       CLI 薄入口
src/
  cli.mjs                       参数解析、编排、落盘、退出码（可被测试直接调用）
  config.mjs                    配置与 .env 加载
  http.mjs                      统一 HTTP 客户端（按域名节流、限流与故障分类、尊重 Retry-After）
  collect.mjs                   采集调度（并行、失败隔离、关键源判定）
  sources/                      各数据源适配器
  analyze.mjs                   统计与洞察（纯函数，可单测）
  report.mjs                    页面组装
  render.mjs                    SVG/HTML 组件
  store.mjs                     ISO 周计算与持久化
  text.mjs                      标题分词、主题与疾病归类
test/                           单元测试（node:test，离线可跑）
scripts/setup.mjs               交互式配置向导（换领域）
scripts/doctor.mjs              环境与数据源自检
scripts/demo.mjs                用固定快照生成示例站点
scripts/migrate-history.mjs     一次性迁移：修正旧版周标签错位
fixtures/                       测试与示例使用的固定快照
docs/demo/                      生成的示例站点
```

## 开发

```bash
npm test        # 全部单元测试，不联网
npm run demo    # 用固定快照重新生成 docs/demo
```

测试覆盖了几处曾经真实出过问题的回归点：周标签错位、环比自比、新晋关键词恒空、占比分母、双轴归一、URL 注入。

## 部署

任意能跑 Node 的环境加一个定时任务即可。示例（每周一 00:00 UTC，即北京时间 08:00）：

```cron
0 0 * * 1  cd /path/to/domain-radar && /usr/bin/node radar.mjs >> radar.log 2>&1
```

运行失败时进程返回非零码，可据此接入告警。若用 GitHub Actions 定时跑并发布到 Pages，需在仓库 secrets 中配置 `OPENALEX_API_KEY` 与 `CONTACT_EMAIL`：

```yaml
on:
  schedule:
    - cron: "0 0 * * 1"
  workflow_dispatch:
```

## 数据来源与致谢

全部使用公开免费接口，遵循各站点的使用条款：PubMed E-utilities、OpenAlex、EuropePMC、ClinicalTrials.gov、SEC EDGAR、arXiv、GDELT。使用前请按各自要求填写真实联系方式，并控制请求频率（本项目已在客户端做了节流）。

## 许可

MIT
