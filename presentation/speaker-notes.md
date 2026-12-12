# SUS: speaker notes

Generated from `presentation/deck.html` by `build_pdf.py`.

## 1. SUS

Introduce the project: SUS. It flags the suspicious accounts behind a trend and ranks Twitter topics by how much of their engagement comes from fake or coordinated accounts.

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

## 7. SUS finds the topics a network is pushing

SUS works in three steps. It streams every engagement event, scores the account behind each one with a profile score and a coordination score, and ranks topics by the share of their engagement that comes from suspicious accounts.

## 8. Tools and technologies

Five tools. Apache Kafka carries the stream of engagement events, Apache HBase stores the accounts, tweets and counts, Prometheus collects the live numbers, Grafana shows the ranking as it changes, and two real, labelled bot datasets to test on: fox8-23, an AI-written botnet from 2023, and cresci-2017, older spambots.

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

## 16. Second test: older spambots, cresci-2017

A second, harder test: cresci-2017, a well-known set of older social and traditional spambots, with 9,114 bots and 1,083 humans that have tweets. Here SUS does much worse. Profile signals catch 3.6 percent of the bots, coordination only 0.4 percent, and both together 4.0 percent: 362 of 9,114. When SUS does flag an account it is usually right, 94 percent precision, but most of these bots slip through. These bots rarely engage with the same tweets as each other in this data, so the coordination signal has little to work with. The lesson: no single signal catches every kind of bot.

## 17. The most targeted niches

The ranking on the dashboard sample. The niches with the highest share of suspicious engagement are all crypto: ripple, KuCoin, Binance Blockchain Week, crypto exchanges and bitcoin, which matches what the fox8 network promoted.

## 18. Every country, one map

Both datasets together feed a public dashboard: a world map coloured by the share of fake engagement in each country, with the most fake-pushed agendas and hashtags. It has a switch between two views. Detected by SUS: 21 percent of the 272 thousand hashtag engagements came from accounts SUS flags. Known fake, from the datasets' own labels: 56 percent. The gap between the two is what SUS still misses, mostly the cresci spambots. One caution: these are research samples, not random ones, so a country's share shows how the data was collected, not how many bots that country really has.

## 19. Conclusion

To conclude. Our results come from a network caught in 2023: one operator used ChatGPT to run 1,140 accounts that looked human, and profile checks alone missed almost all of them. AI tools are far stronger today, so fake crowds are cheaper to run and even harder to spot. Looking at how accounts act together caught that network, but older spambots slipped past it, so no single signal is enough. The bigger lesson is for all of us: a trending topic is not always a real one. Before you trust or share a trend, ask who is really behind it.

## 20. Thank you!

Thank the audience and take questions. The QR code opens the live dashboard, where anyone can explore the world map and switch between what SUS detects and what the datasets label as bots.
