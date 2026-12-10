# SUS

[![tests](https://github.com/loueylahwel/SUS/actions/workflows/tests.yml/badge.svg)](https://github.com/loueylahwel/SUS/actions/workflows/tests.yml)

**SUS** flags the suspicious accounts behind a trend: a streaming pipeline (Kafka → Apache HBase → Grafana) that ranks Twitter topics and niches by how much of their engagement (likes, replies, retweets) comes from fake or bot-like accounts.

> **Presentation:** [presentation/Sus.pdf](presentation/Sus.pdf) (18 slides) with [speaker notes](presentation/speaker-notes.md).

> **Status: working prototype.** The full stack (Kafka → HBase → Prometheus → Grafana) runs end to end with one command, and the logic is covered by unit tests. The bundled sample data is **synthetic**, so its results show that the code works, not that any real topic is manipulated.

## How it works

```
CSV / Twitter data ─► ingest.py ─► Kafka topic "engagements"
                                      │
                                      ▼
                         consumer.py: score accounts (scoring.py),
                         extract topics (topics.py), sentiment (sentiment.py),
                         write to HBase
                                      │                 │
                                      ▼                 ▼
                              HBase tables        Prometheus metrics ─► Grafana dashboard
                                      │
                                      ▼
                         report.py: topics ranked by suspicious ratio
```

| Layer | File | Role |
|---|---|---|
| Automation | `docker-compose.yml`, `scripts/demo.sh` | HBase (+ZooKeeper, Thrift), Kafka, Prometheus, Grafana; one-command demo |
| Ingestion | `sus/ingest.py` | Reads engagement events from CSV, publishes to Kafka |
| Analysis | `sus/consumer.py`, `pipeline.py` | Scores each account, extracts topics and sentiment, stores results |
| Scoring | `sus/scoring.py` | Heuristic bot score in [0, 1] from 7 profile signals |
| Coordination | `sus/coordination.py` | Co-engagement partners: accounts that repeatedly engage with the same tweets |
| Topics | `sus/topics.py` | Hashtags plus keywords mapped to niches (`bitcoin` → `crypto`) |
| Sentiment | `sus/sentiment.py` | Lexicon-based score in [-1, 1] |
| Storage | `sus/store.py`, `keys.py` | HBase backend (plus an in-memory backend for tests) |
| Ranking | `sus/ranking.py`, `report.py` | Topics sorted by suspicious-engagement ratio |
| Visualization | `grafana/` | Pre-provisioned Prometheus data source and dashboard |
| Evaluation | `sus/evaluate.py` | Precision and recall against labelled data |

### Bot score signals

| Signal | Weight | Suspicious when |
|---|---|---|
| New account | 0.25 | younger than 30 days |
| Follower / following ratio | 0.20 | followers under 10% of following |
| Posting rate | 0.20 | more than 10 (or 50) posts per day on average |
| Default avatar | 0.10 | no custom profile picture |
| Username digits | 0.10 | 20% or more of the username is digits |
| Duplicate text | 0.10 | the same text posted by other accounts |
| Fast reply | 0.05 | reply within 5 seconds of the original tweet |

### Coordination score

Two accounts become **coordination partners** once they have retweeted, replied to or liked the same 3 tweets (`MIN_SHARED_TWEETS`). An account's coordination score is `partners / 5`, capped at 1. A tweet that more than 200 accounts engaged with is treated as viral and creates no new pairs.

Counting repeated pairs, not just busy tweets, is deliberate. Thousands of strangers retweet the same viral post, but the same two strangers rarely meet again and again. Repeated co-engagement by the same pairs is the footprint of a network.

The score is computed while streaming, from the evidence seen so far. An account's first engagements score low, and the score rises as the network reveals itself.

**Restarts.** The partner and duplicate-text counts live in the consumer's memory. On start, the consumer replays the Kafka topic from the beginning into those counts, writing nothing to HBase, so a restarted consumer picks up where it left off (`--skip-rebuild` turns this off). On the 45k-event fox8 sample this takes a few seconds.

### Suspicious engagements

An engagement is **suspicious** when its account has a bot score of at least `0.6` (`SUSPICIOUS_THRESHOLD`) **or** a coordination score of at least `0.6`, meaning 3 or more partners (`COORDINATION_THRESHOLD`). A topic's **suspicious ratio** is suspicious engagements divided by all engagements.

These are heuristics. A high score is evidence, not proof, that an account is fake or coordinated.

### Per country, worldwide

Every engagement is also counted under the **country of the engaging account** (`sus/geo.py`):

1. the tweet's place tag (`place_country`), when Twitter attached one: reliable but rare;
2. otherwise the free-text profile location (`actor_location`), matched against every country name, common spellings ("Brasil", "UK"), big cities and US states ("Texas", "Austin, TX" → US);
3. otherwise **Unknown** (`ZZ`), which the country views leave out.

A profile location is self-declared, so the country is **where the account says it is**. Fake networks usually pose as locals of the country they target, so that is also the country they are trying to influence.

Each country gets its own fake-engagement share and its own ranking of pushed topics:

```bash
python -m sus.report --countries          # countries by fake-engagement share
python -m sus.report --country US         # the most pushed topics in one country
```

**Agendas.** Hashtags are grouped into agendas a normal reader understands (`sus/agenda.py`): Crypto & finance, News & media, Politics, Health, Tech & AI, Sports, Entertainment, Marketing & giveaways, Lifestyle & mood, and Other. They describe subject areas, not political sides.

The Grafana dashboard **SUS: Fake Engagement by Country** (http://localhost:3030/d/sus-countries) shows a world map coloured by fake-engagement share, and a country picker for each country's topics.

On the fox8-23 sample, the United States stands out: 9.4% of its engagement is suspicious, with #crypto the most pushed topic. The fox8 bots list US states as their location, so they pose as Americans. About a third of the engagement has no usable location.

### Public results dashboard

`site/` is a stand-alone web page for non-technical readers: a world map of **all 249 countries** coloured by fake-engagement share, a search box for any country, that country's most fake-pushed agendas and hashtags, and a table of every country. Countries the data does not cover show as "no data", and countries with under 50 engagements are marked "low data".

It needs no Docker: open `site/index.html` in a browser (an internet connection loads the map), or serve it with `python3 -m http.server 8765 --directory site`. Rebuild its data from our results with:

```bash
python -m sus.export data/fox8_events.csv     # from the dataset, in memory
python -m sus.export --from-hbase             # or from what the live pipeline stored
```

On the full fox8-23 dataset, 56 of 249 countries have data. The United States shows 60% fake engagement, with Crypto & finance (88% fake) as its most fake-pushed agenda.

## HBase tables

Row keys are designed around the queries.

| Table | Row key | Column families | Purpose |
|---|---|---|---|
| `accounts` | `user_id` | `p` (profile), `s` (score) | account features and bot score |
| `tweets` | `tweet_id` | `t` (text), `n` (niches, sentiment) | tweet text, extracted topics, sentiment |
| `engagements` | `topic\|reversed_ts\|event_id` | `e` | recent events per topic in one scan |
| `topic_stats` | `topic\|yyyymmddhh` | `s` | hourly counters (`total`, `suspicious`, `sentiment_milli`) using HBase atomic increments |
| `country_stats` | `country\|topic\|yyyymmddhh` | `s` | the same counters per country: one country is one prefix scan (`US\|`) |

Counters are only incremented when an engagement row is new, so replaying Kafka messages does not double-count.

## Quick start

### Demo in one command (needs Docker)

```bash
python3 -m venv .venv
.venv/bin/pip install -e ".[dev]"
scripts/demo.sh
```

The script starts the stack, waits for HBase and Kafka, resets the tables, starts the consumer, publishes `data/sample_engagements.csv`, waits for processing, and prints the ranking. Pass another CSV as the first argument to use your own data. It wipes the HBase tables and the Kafka topic each run.

Then open:

| Service | URL |
|---|---|
| Grafana dashboard | http://localhost:3030/d/sus (opens read-only without a login; `admin` / `admin` to edit, local only) |
| Grafana, per country | http://localhost:3030/d/sus-countries (world map and country picker) |
| Prometheus | http://localhost:9091 |
| HBase master UI | http://localhost:16010 |

The consumer keeps running so the dashboard stays live. Stop everything with:

```bash
kill "$(cat .consumer.pid)"
docker compose down
```

### 1. Install

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
```

### 2. Run the tests (no infrastructure needed)

```bash
python -m pytest -q
```

### 3. Generate and evaluate the synthetic data

```bash
python -m scripts.generate_sample --out data/sample_engagements.csv
python -m sus.evaluate data/sample_engagements.csv
```

On the synthetic data the score separates bots from humans perfectly. That is expected, because the generator was written to produce the patterns the heuristics look for. **It is not evidence that the heuristics work on real Twitter data.** For that, see [Results on real data](#results-on-real-data-fox8-23) below.

### 4. Run the full stack step by step (needs Docker)

```bash
docker compose up -d
python -m sus.admin wait                   # until HBase and Kafka answer
python -m sus.consumer                     # in a second terminal
python -m sus.ingest data/sample_engagements.csv
python -m sus.report --min-engagements 20  # after events are processed
```

The consumer serves Prometheus metrics on port 8000: `sus_topic_suspicious_ratio`, `sus_topic_engagements_total` and `sus_topic_avg_sentiment`, each labelled by `topic`; and per country `sus_country_suspicious_ratio`, `sus_country_engagements_total` (labelled `country`, `country_name`), `sus_country_topic_suspicious_ratio` and `sus_country_topic_suspicious_engagements` (labelled `country`, `topic`). Prometheus scrapes them, and the provisioned Grafana dashboard shows the suspicious ratio and the engagements per topic.

### Ports

| Port | Service |
|---|---|
| 9090 | HBase Thrift gateway (used by `happybase`) |
| 9091 | Prometheus (moved off 9090) |
| 9092 | Kafka |
| 3030 | Grafana (set `SUS_GRAFANA_PORT` to change) |
| 8000 | Consumer metrics |
| 16010 | HBase master UI |

## Results on real data (fox8-23)

### Dataset

[fox8-23](https://doi.org/10.5281/zenodo.8035289) (Yang & Menczer, 2023, CC BY 4.0) has 1,140 ChatGPT-powered bots from one coordinated network ("fox8", promoting crypto and news sites) and 1,140 human accounts from four older labelled datasets. Each account has up to 200 tweets with full profiles, 368,028 tweets in total. Paper: [Anatomy of an AI-powered malicious social botnet](https://arxiv.org/abs/2307.16336).

```bash
mkdir -p data/raw/fox8
curl -L -o data/raw/fox8/fox8_23_dataset.ndjson.gz \
  "https://zenodo.org/records/8035290/files/fox8_23_dataset.ndjson.gz?download=1"
md5sum data/raw/fox8/fox8_23_dataset.ndjson.gz   # 15fe7f6fbd610084283587f97984792b
python -m scripts.convert_fox8 data/raw/fox8/fox8_23_dataset.ndjson.gz --out data/fox8_events.csv
python -m sus.evaluate data/fox8_events.csv
```

The converter turns each tweet into one engagement event (retweet, reply or post). Add `--max-tweets-per-user 20` for a 45k-event file that is quick to run through the live stack. The raw and converted files are not committed (`data/raw/`, `data/fox8_events*.csv`).

### Profile heuristics alone mostly miss modern bots

| Threshold | Precision | Recall |
|---|---|---|
| 0.6 (default) | 0.857 | **0.016** |
| 0.4 | 0.913 | 0.232 |
| 0.25 | 0.858 | 0.307 |
| 0.2 | 0.750 | 0.383 |

AUC = 0.667, where 0.5 is random.

At the default threshold the score catches 18 of 1,140 bots. What it flags is mostly right, but almost every bot passes. Average signal values for bots against humans show why:

| Signal | Bots | Humans |
|---|---|---|
| New account | 0.28 | 0.03 |
| Default avatar | 0.23 | 0.01 |
| Username digits | 0.18 | 0.06 |
| Posting rate | 0.23 | 0.19 |
| Follower ratio | 0.16 | 0.12 |
| Duplicate text | 0.02 | 0.00 |
| Fast reply | 0.00 | 0.00 |

The fox8 bots have ordinary-looking profiles, and because ChatGPT writes each post, they almost never repeat text. This matches the paper's finding that state-of-the-art detectors fail on these accounts.

### The coordination score catches them

`python -m sus.evaluate data/fox8_events.csv` on all 2,279 accounts with tweets:

| Detector | Precision | Recall | Bots caught | Humans wrongly flagged |
|---|---|---|---|---|
| Profile bot score only | 0.857 | 0.016 | 18 / 1,140 | 3 |
| Coordination score only | 0.953 | 0.982 | 1,120 / 1,140 | 55 |
| **Combined (what the pipeline uses)** | **0.951** | **0.982** | **1,120 / 1,140** | **58** |

The full 368k-event run takes about 35 seconds and 550 MB of memory.

**Where it fails:**
- **False positives are real communities.** By source dataset they come from botometer-feedback (29), midterm-2018 (16), varol-icwsm (6) and gilani-17 (4), out of 285 humans each. Their median is 4 partners, just over the threshold. They look like tight human groups replying to the same conversations. A close-knit real community resembles a small coordinated network, so a flag is a lead to investigate, not a verdict.
- **The 20 missed bots** have 0 or 1 partners: they barely engaged with tweets anyone else touched.

**Live ranking.** `scripts/demo.sh data/fox8_events_small.csv` runs 45,260 events (20 per account) through Kafka, HBase and Prometheus. That yields 14,103 topic engagements, and crypto niches top the ranking:

| Topic | Engagements | Suspicious ratio |
|---|---|---|
| #ripple | 91 | 0.242 |
| #kucoinspotlight | 66 | 0.227 |
| #binanceblockchainweek | 91 | 0.187 |
| #cryptoexchange | 59 | 0.186 |
| #bitcoin | 311 | 0.161 |

These ratios are lower than the account-level recall for two reasons. The sample has fewer shared tweets. And while streaming, a bot's early engagements are counted before its partners appear.

**Caveat on the benchmark.** The bots are one network active in the same months. The humans were sampled from four datasets collected years apart, so they share far fewer tweets than real users in the same conversations would. That makes coordination easier to see here than in a live feed, and this result is an upper bound. Measuring it fairly would need humans sampled from the same time and conversations as the bots.

## Configuration

Environment variables (defaults in `sus/config.py`):

| Variable | Default |
|---|---|
| `SUS_KAFKA_BOOTSTRAP` | `localhost:9092` |
| `SUS_KAFKA_TOPIC` | `engagements` |
| `SUS_KAFKA_GROUP` | `sus-analysis` |
| `SUS_HBASE_HOST` | `localhost` |
| `SUS_HBASE_PORT` | `9090` |
| `SUS_METRICS_PORT` | `8000` |
| `SUS_MIN_TOPIC_ENGAGEMENTS` | `20` (topics below this are not exported as metrics) |
| `SUS_MIN_COUNTRY_ENGAGEMENTS` | `1` (every country with any data is exported) |
| `SUS_MIN_COUNTRY_TOPIC_ENGAGEMENTS` | `5` (a topic inside one country needs this many) |
| `SUS_SETTLE_TIMEOUT` | `1800` seconds (`admin settle`) |
| `SUS_GRAFANA_PORT` | `3030` |

## Input format

One row per engagement. Columns are listed in `sus/ingest.py` (`EVENT_FIELDS`):
`event_id, timestamp, event_type, tweet_id, tweet_text, author_id, actor_id, actor_username, actor_created_at, actor_followers, actor_following, actor_statuses, actor_default_avatar, reply_latency_seconds`.

Two optional columns give the account's country: `actor_location` (free-text profile location) and `place_country` (ISO code of the tweet's place tag). Without them every engagement counts as Unknown.

`is_bot_truth` (0/1) is optional. It is used only by `sus.evaluate`, never by the pipeline.

## Known limitations

- **Simple topics.** Topics are hashtags plus a hand-written keyword list (`NICHE_KEYWORDS`). There is no automatic clustering.
- **Simple sentiment.** The lexicon counts positive and negative words, so it misses negation and sarcasm. VADER is a stronger drop-in.
- **Profile heuristics miss modern bots.** On fox8-23 they catch 1.6% of bots alone. The coordination score carries the detection (see above).
- **Coordination flags real communities too.** About 5% of fox8-23 humans are flagged, mostly tight groups in the same conversations.
- **Detection state is rebuilt by replay.** It survives restarts only while Kafka keeps the events (its retention period). Rebuild time grows with the topic.
- **Countries are self-declared.** The country comes from the profile location unless the tweet has a place tag, and a fake account can claim any country. A third of fox8 engagement has no usable location, and most of the rest is in the US, so many countries have little data.
- **Single-node demo stack.** `harisekhon/hbase` runs HBase in one container. Fine for a demo, not for production.
- **Replay safety assumes one writer per event.** Two consumers writing the same event at the same instant could still double-count.

## Presentation

The slides are plain HTML in `presentation/deck.html` (styles in `presentation/style.css`). Rebuild the PDF and speaker notes with:

```bash
python presentation/build_pdf.py
```

It needs Google Chrome or Chromium, and a network connection for the web fonts.

## Ethics and scope

- Use public or dataset data only. Do not scrape accounts, and do not store more personal detail than the analysis needs.
- Report topics and aggregate ratios, not named individuals.
- This is for research and education. Do not use it to target or harass accounts.

## License

MIT. See [LICENSE](LICENSE).
