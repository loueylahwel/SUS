# CIB-Rank: speaker notes

Generated from `presentation/deck.html` by `build_pdf.py`.

## 1. CIB-

Introduce the project: CIB-Rank stands for Coordinated Inauthentic Behavior Rank. It is a NoSQL pipeline built on Apache HBase that ranks Twitter topics by how much of their engagement comes from fake or coordinated accounts. The drawing on the right is the idea in one picture: the orange accounts are all linked to each other, a coordinated cluster, while the grey ones are ordinary users.

## 2. Which topics get the most fake engagement?

The question behind the project: some topics look popular because fake accounts react and comment on them. CIB-Rank ranks topics by the share of engagement that comes from suspicious accounts. Three audiences care: brands checking whether their buzz is real, researchers looking for where networks operate, and journalists or platform teams deciding where to look first.

## 3. Fake accounts don’t act alone. They act

This is the core idea, and the reason for the name. Coordinated inauthentic behaviour is a group pattern. Modern bots, especially ones written by language models, can have ordinary-looking profiles, so checking one account at a time misses them. What gives a network away is that its accounts keep engaging with the same tweets.

## 4. A five-layer streaming pipeline

The architecture follows the classic layered design. Ingestion reads tweets from a CSV and publishes each one to Kafka as an engagement event. Kafka buffers them and keeps them, so they can be replayed. The consumer is the analysis layer: it scores each account, extracts topics and sentiment, and writes to HBase. HBase is the storage layer. The consumer also exposes metrics that Prometheus scrapes and Grafana shows. Docker Compose is the automation layer, and one script runs the whole demo.

## 5. Why NoSQL here, not SQL

Why a NoSQL store for this project. A relational database could hold this data, but the workload plays to HBase's strengths. Engagement events arrive as a continuous stream of writes. Topic totals are counters that change all the time, and HBase increments them atomically on the server instead of locking a row. Adding a new detection signal is just writing a new column, with no schema migration. And HBase splits its data across servers automatically as it grows. What we give up is joins, which SQL is best at, but we do not need them: each table's row key is designed for the one query that reads it.

## 6. Built for heavy write streams

The four HBase features the design relies on. It is a wide-column store on top of Hadoop HDFS. Column families keep data that is read together in the same place. In HBase the row key is the main design decision, because rows are sorted by key: a topic-then-hour key makes a topic's history one contiguous scan. Atomic counters let the consumer increment topic totals on the server without reading them first. And HBase scales writes by splitting regions across servers.

## 7. Four tables, keyed by reads

The four HBase tables. Accounts and tweets are keyed by their IDs. Engagements use a composite key, topic then reversed timestamp then event ID, so the newest events of one topic come first in a scan. topic_stats has one row per topic per hour, with atomic counters for total and suspicious engagements and a sentiment sum. One design detail: counters only move when the engagement row is new. We tested replaying all the Kafka messages a second time, and the totals stayed exactly the same.

## 8. Two scores per account

Each account gets two scores. The profile bot score is a weighted average of seven classic signals from the account itself. The coordination score looks at behaviour across accounts. An engagement counts as suspicious if either score reaches 0.6, and a topic's suspicious ratio is the share of its engagements that are suspicious. These are heuristics: a high score is evidence, not proof.

## 9. Partners keep meeting

How the coordination score works, in three steps. For every tweet we keep the set of accounts that engaged with it. When a new account engages, we add one to the count of every pair it forms with the accounts already there. A pair that reaches three shared tweets becomes partners. An account with three or more partners is coordinated. Counting repeated pairs instead of busy tweets matters: a viral post brings thousands of strangers together once, while a network brings the same accounts together again and again. Viral tweets with more than 200 engagers are skipped. The score is computed while streaming, so an account's first engagements score low until its network shows up.

## 10. Tested on a real botnet

For real data we used fox8-23, published in 2023 by Indiana University's Observatory on Social Media. It contains 1,140 bots from one network that used ChatGPT to write its posts, and 1,140 human accounts from four older labelled datasets: 368 thousand tweets in total, with full profiles. We chose it over the Cresci 2017 set because it is newer and because it is a real coordinated network, which is exactly what CIB-Rank is meant to find. Each tweet was converted into one engagement event: a retweet, a reply or a post.

## 11. Profiles miss LLM bots

The first finding. Using only the profile signals, the score caught 18 of the 1,140 bots: 1.6 percent. The table shows why. The bots look a little newer and use the default avatar more, but on most signals they are close to the humans. And because ChatGPT writes each post, they almost never repeat text, so the duplicate-text signal is nearly zero. This matches the dataset paper, which reports that state-of-the-art detectors fail on these accounts.

## 12. Coordination catches 98%

The second finding. Adding the coordination score takes recall from 1.6 percent to 98.2 percent, at 95.1 percent precision: 1,120 of the 1,140 bots are found, against 18 before, about 62 times more. The cost is 58 humans flagged by mistake, about 5 percent, which we come back to on the limits slide. The whole 368 thousand events run through the evaluation in about 35 seconds.

## 13. The live dashboard

This is the Grafana dashboard running on 45 thousand fox8 events, 20 per account, streamed through Kafka and HBase. Top left is the ranking: the share of each topic's engagement that is suspicious. Top right shows volume, where crypto and breaking news are the biggest topics. Bottom left is the ratio over time for the top ten topics, and bottom right the average sentiment per topic. Everything is provisioned automatically when the stack starts.

## 14. Crypto niches top the list

The resulting ranking from the live run. The niches with the highest share of suspicious engagement are all crypto: ripple, KuCoin, Binance Blockchain Week, crypto exchanges and bitcoin. That fits the fox8 network, which promoted crypto sites. The ratios are lower than the 98 percent account-level recall for two reasons: in a stream, a bot's early engagements are counted before its network is visible, and this demo sample keeps only 20 tweets per account, so accounts share fewer tweets.

## 15. How we know it works

How we checked the system. There are 33 unit tests covering the scoring, the coordination tracker, replay and restart behaviour, and the dataset converter, and GitHub Actions runs them on every push. Two properties were checked on the live stack. Replay safety: running every Kafka message through a second time left the HBase totals exactly the same. Restart safety: the coordination state lives in memory, so on start the consumer now replays the Kafka topic to rebuild it before processing anything new. And the whole pipeline runs end to end on 45 thousand real events with one command.

## 16. What the results don’t prove

Three honest limits. First, about 5 percent of humans are flagged, mostly tight communities that keep replying to the same conversations: a close-knit real group can look like a small network, so a flag should start an investigation, not end one. Second, the benchmark makes coordination easier to see than real life, because its human accounts were sampled from separate, older datasets and rarely overlap. The 98 percent is an upper bound. A fair test would need humans from the same time and conversations as the bots. Third, this is a single-node demo: HBase runs in one container, and real Twitter volume would need a proper cluster.

## 17. One command runs it all

Demo time. One script starts the Docker stack, waits until HBase and Kafka answer, resets the tables and the Kafka topic for a clean run, starts the consumer, streams the events and prints the ranking. Then open Grafana for the live dashboard, and the HBase master UI to show the four tables.

## 18. Thank

Thank the audience and take questions. The code, the README with all results, and the instructions to reproduce them are in the public repository.
