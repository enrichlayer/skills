# Best Customer Segments

See which kinds of customers are worth the most to you. Give it the customer file you already have, or paste the list into the chat: emails are enough, and spend, plan or churn columns are used when they're there. It adds company details, groups your customers by industry, company size, country and account size (and optionally headcount growth and funding), and delivers a one-file report showing which segments pay the most, which churn, and where your revenue comes from.

The report ends with an ideal customer profile based on your own data, with your best accounts as seeds, ready to hand to `lookalike-accounts` (or to `icp-account-list` with a company list you supply). Segments are patterns, not causes: small groups are hidden or marked, and every figure shows what it's based on. No person-level data is looked up.

## Example prompts
- "Which customer segments pay the most? Here's our customer export with MRR."
- "Who churns? Break it down by company size and industry."
- "What should our ICP be, based on our top 50 accounts by revenue?"
- "Segment report with growth and funding, and show me 5 companies similar to our best segment."

## Credit estimate
Comparing work vs personal email and account sizes is free, and matching domains to companies is free. Company details cost **1 credit per account**, or up to **2** with 12-month growth and funding: 50 accounts is **50 credits** (up to 100 with growth). Domains that match no company cost nothing. If a profile hasn't been looked up in the last 30 days it is fetched live for +9, so the worst case for 50 accounts is 500 (550 with growth). Previewing similar companies is opt-in at 1 credit each. The skill quotes the cost and waits for your go-ahead, then reports what was actually spent.

**On v3:** segmentation, growth, funding and the ICP all work from your list. Filtered company search isn't available yet, so the "new matching companies" preview comes from companies similar to your best accounts rather than a search of the whole market.

## Output preview

| Size | Accounts | Share of revenue | Avg revenue / account | Churn | Revenue index |
|---|---|---|---|---|---|
| 51–200 | 14 | 38% | 2,900 | 4% | 1.8 |
| 11–50 | 19 | 22% | 1,200 | 11% | 0.8 |

Best: 51–200 person financial-services companies pay 2.2× the average and none churned (9 accounts).
