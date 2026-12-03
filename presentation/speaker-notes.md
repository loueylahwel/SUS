# CIB-Rank: speaker notes

Generated from `presentation/deck.html` by `build_pdf.py`.

## 1. CIB-Rank

Introduce the project: CIB-Rank, short for Coordinated Inauthentic Behavior Rank. It ranks Twitter topics by how much of their engagement comes from fake or coordinated accounts.

## 2. Outline

Five parts: the problem, the tools, the design, how to run it, and the results on real data.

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

The stack: Python for the code, Apache Kafka for the event stream, Apache HBase for storage, Prometheus and Grafana for the live dashboard, and Docker Compose to start everything with one command. pytest runs 33 automated tests, and fox8-23 is the labelled dataset used for the results.

## 9. Why HBase for this data

Why HBase. The data arrives as a continuous stream of writes, topic totals are counters that change all the time, new detection signals mean new columns, and the data keeps growing. HBase handles each of these well. What it gives up is joins, which we do not need, because each table's row key is designed for the one query that reads it.

## 10. Architecture

The architecture. Tweets are read from a CSV and published to a Kafka topic as engagement events. The analysis service consumes them, scores the account behind each one, and writes to HBase. It also exposes metrics that Prometheus collects. The output is the topic ranking, shown live in Grafana and printed by a report command.

## 11. Four HBase tables

The four tables. Accounts and tweets are keyed by their IDs. Engagements use a composite key, topic then reversed time then event ID, so the newest events of a topic come first in one scan. topic_stats has one row per topic per hour, with counters for total and suspicious engagements. The dashboard only reads that small table.

## 12. Two scores per account

Each account gets two scores. The profile score combines seven signals from the account itself, such as account age, follower ratio, digits in the username and text copied by other accounts. The coordination score counts partners: two accounts that engage with the same three tweets become partners, and three or more partners means coordinated. Posts with more than 200 engagers are ignored, because strangers meet there once. An engagement is suspicious when either score reaches 0.6.

## 13. How coordination partners are found

How partners are found while the data streams in. For every tweet we keep the accounts that engaged with it. Each new engagement adds one to the count of every pair it forms. A pair that reaches three shared tweets becomes partners. Thousands of strangers can meet once on a viral post, but a network keeps meeting.

## 14. How to run it in 3 steps

Running it takes three steps: clone the repository and install it in a virtual environment, run the demo script, which starts the Docker stack, loads the tweets and prints the ranking, then open the Grafana dashboard. The ranking can also be printed from the terminal at any time.

## 15. What you get after a run

After a run there are four outputs: the ranking printed in the terminal, the live Grafana dashboard, the per-topic metrics in Prometheus, and the data itself in the four HBase tables.

## 16. Tested on a real botnet: fox8-23

The results use fox8-23, published in 2023 by Indiana University. It has 1,140 bots from one network that used ChatGPT to write its posts and promoted crypto and news sites, plus 1,140 labelled human accounts: 368 thousand tweets in total.

## 17. Bots caught

The main result. Profile signals alone catch 1.6 percent of the bots, 18 of 1,140, because these AI-written bots look human. Coordination alone catches 98.2 percent, and both together find 1,120 of the 1,140 bots at 95.1 percent precision. 58 humans, about 5 percent, are flagged by mistake: mostly tight groups replying to the same conversations.

## 18. The live dashboard

The Grafana dashboard on a 45 thousand event sample of the dataset. Top left is the ranking, top right the volume of each topic, bottom left the ratio over time for the top ten topics, and bottom right the average sentiment.

## 19. The most targeted niches

The ranking on the dashboard sample. The niches with the highest share of suspicious engagement are all crypto: ripple, KuCoin, Binance Blockchain Week, crypto exchanges and bitcoin, which matches what the fox8 network promoted.

## 20. Conclusion

To conclude: CIB-Rank finds 98 percent of the bots in a real AI-powered botnet; looking at accounts as a group is what makes that possible, since profiles alone find 1.6 percent; and the niches it ranks highest are all crypto. Next steps would be testing with human accounts from the same conversations as the bots, and running HBase on a real cluster.

## 21. Thank you!

Thank the audience and take questions.
