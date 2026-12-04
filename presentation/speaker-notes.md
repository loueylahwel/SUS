# CIB-Rank: speaker notes

Generated from `presentation/deck.html` by `build_pdf.py`.

## 1. CIB-Rank

Introduce the project: CIB-Rank, short for Coordinated Inauthentic Behavior Rank. It ranks Twitter topics by how much of their engagement comes from fake or coordinated accounts.

## 2. Outline

Four parts: the problem, the tools, the design, and the results on real data.

## 3. What is fake engagement?

Fake engagement: one operator runs many accounts, and they all like, reply to and retweet the same posts. The topic starts to trend and looks popular. The question is whether that popularity is real.

## 4. The problem: modern bots look human

Classic bots were easy to spot: brand-new accounts, default avatars, the same text posted again and again. Bots written by language models have normal-looking profiles and every post is unique. Looking at one account at a time no longer works.

## 5. Key idea: fake accounts act together

The key idea behind the name: coordinated inauthentic behaviour is a group pattern. One account can look normal, but a group of accounts that keeps engaging with the same tweets again and again gives the network away.

## 6. Rank topics by their share of fake engagement

The goal is a ranking of topics by the share of their engagement that comes from suspicious accounts. The research question compares two ways of finding those accounts: profile signals, one account at a time, and coordination, accounts together.

## 7. CIB-Rank finds the topics a network is pushing

CIB-Rank works in three steps. It streams every engagement event, scores the account behind each one with a profile score and a coordination score, and ranks topics by the share of their engagement that comes from suspicious accounts.

## 8. Tools and technologies

Five tools. Apache Kafka carries the stream of engagement events, Apache HBase stores the accounts, tweets and counts, Prometheus collects the live numbers, Grafana shows the ranking as it changes, and fox8-23 is the real, labelled bot dataset we tested on.

## 9. Why HBase for this data

Why HBase fits this data, in three points. Engagement never stops arriving, and HBase is built to save a constant flow of writes. Topic totals are counters, and HBase increases them directly on the server without locking anything. And as the data grows, HBase spreads it across more machines. Each table's key is chosen for the one question it answers, so no joins are needed.

## 10. Architecture

The architecture. Tweets are read from a CSV and published to a Kafka topic as engagement events. The analysis service consumes them, scores the account behind each one, and writes to HBase. It also exposes metrics that Prometheus collects. The output is the topic ranking, shown live in Grafana and printed by a report command.

## 11. Four HBase tables

The four tables. Accounts and tweets are keyed by their IDs. Engagements use a composite key, topic then reversed time then event ID, so the newest events of a topic come first in one scan. topic_stats has one row per topic per hour, with counters for total and suspicious engagements. The dashboard only reads that small table.

## 12. Two scores per account

Each account gets two scores. The profile score combines seven signals from the account itself, such as account age, follower ratio, digits in the username and text copied by other accounts. The coordination score counts partners: two accounts that engage with the same three tweets become partners, and three or more partners means coordinated. Posts with more than 200 engagers are ignored, because strangers meet there once. An engagement is suspicious when either score reaches 0.6.

## 13. How we spot a network

How we spot a network. For every tweet we note which accounts liked, replied to or shared it. Whenever two accounts engage with the same tweet, they have met once. Two accounts that meet three times become partners, and an account with three or more partners is flagged as part of a group. A viral post brings thousands of strangers together once, so very busy posts are ignored; what gives a fake network away is that the same accounts meet again and again.

## 14. Tested on a real botnet: fox8-23

The results use fox8-23, published in 2023 by Indiana University. It has 1,140 bots from one network that used ChatGPT to write its posts and promoted crypto and news sites, plus 1,140 labelled human accounts: 368 thousand tweets in total.

## 15. Bots caught

The main result. Profile signals alone catch 1.6 percent of the bots, 18 of 1,140, because these AI-written bots look human. Coordination alone catches 98.2 percent, and both together find 1,120 of the 1,140 bots at 95.1 percent precision. 58 humans, about 5 percent, are flagged by mistake: mostly tight groups replying to the same conversations.

## 16. The most targeted niches

The ranking on the dashboard sample. The niches with the highest share of suspicious engagement are all crypto: ripple, KuCoin, Binance Blockchain Week, crypto exchanges and bitcoin, which matches what the fox8 network promoted.

## 17. Conclusion

To conclude. Our results come from a network caught in 2023: one operator used ChatGPT to run 1,140 accounts that looked human, and profile checks alone missed almost all of them. AI tools are far stronger today, so fake crowds are cheaper to run and even harder to spot. Looking at how accounts act together still works, but the bigger lesson is for all of us: a trending topic is not always a real one. Before you trust or share a trend, ask who is really behind it.

## 18. Thank you!

Thank the audience and take questions.
