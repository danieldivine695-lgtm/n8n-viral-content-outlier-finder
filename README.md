# Viral Content Outlier Finder

Finds videos that beat a creator's normal views and writes original scripts from the approved ideas.

Built by Divine Iweajunwa with **Claude Code** and **n8n**.

## How it works

**Every morning:** pulls the latest Shorts (YouTube Data API), Reels and TikToks (Apify) from the competitor list, works out each creator's normal views (median of settled videos) and flags any recent video at **3x or more**. Claude explains why each one worked and suggests an original angle and hook for our creator. Ideas land in the Airtable **Content board** (New, Approved, Rejected, Saved, Scripting, Filming, Editing, Published) and a daily report goes out by email. Each video is reported once.

**Every 15 minutes:** ideas set to **Approved** get a script in the creator's voice: 3 hooks, a visual hook (opening shot, camera, props, movement), script, on-screen text, caption, CTA and a list of health claims to source before filming. No invented studies.

**06:30 daily:** a Story plan from the weekly strategy.

## Flow

Pink steps start the workflow. Orange steps use AI.

```mermaid
flowchart TD
  n1(["Every morning"]):::trigger
  n2(["Run by hand"]):::trigger
  n3["Settings"]
  n4["Create reported table"]
  n5["Reported videos"]
  n6["YouTube creators"]
  n7["YouTube: channel"]
  n8["YouTube: latest uploads"]
  n9["YouTube: video stats"]
  n10["Normalize YouTube"]
  n11["Apify: Instagram Reels"]
  n12["Apify: TikTok videos"]
  n13["Find outliers"]
  n14{"Any outliers?"}
  n15["Claude: why it worked"]:::ai
  n16["Board and report"]
  n17["Airtable batches"]
  n18["Airtable: add ideas"]
  n19["Gmail: daily report"]
  n20["Reported rows"]
  n21["Save reported"]
  n22["Nothing new"]
  n23(["Every 15 minutes"]):::trigger
  n24["Airtable: approved ideas"]
  n25["Script requests"]
  n26["Claude: write script"]:::ai
  n27["Script fields"]
  n28["Airtable: save script"]
  n29(["Every morning 6:30"]):::trigger
  n30["Story plan request"]
  n31["Claude: plan Stories"]:::ai
  n32["Story plan"]
  n33["Gmail: Story plan"]
  n34{"Plan written?"}
  n35["Airtable: save Story plan"]
  n1 --> n3
  n1 --> n5
  n2 --> n3
  n2 --> n5
  n3 --> n4
  n5 --> n6
  n6 --> n7
  n7 --> n8
  n8 --> n9
  n9 --> n10
  n10 --> n11
  n11 --> n12
  n12 --> n13
  n13 --> n14
  n14 -->|yes| n15
  n14 -->|no| n22
  n15 --> n16
  n16 --> n17
  n16 --> n19
  n16 --> n20
  n17 --> n18
  n20 --> n21
  n22 --> n19
  n23 --> n3
  n23 --> n24
  n24 --> n25
  n25 --> n26
  n26 --> n27
  n27 --> n28
  n29 --> n3
  n29 --> n30
  n30 --> n31
  n31 --> n32
  n32 --> n33
  n32 --> n34
  n34 -->|yes| n35
  classDef trigger fill:#fde8e4,stroke:#ea4b71,color:#1f1f1f
  classDef ai fill:#f6e7d8,stroke:#d97757,color:#1f1f1f
```

## Connections it needs

| Credential | n8n type | Used by |
| --- | --- | --- |
| YouTube Data API key | Query Auth | YouTube: channel, YouTube: latest uploads, YouTube: video stats |
| Apify token (Bearer) | Header Auth | Apify: Instagram Reels, Apify: TikTok videos |
| Claude API key (x-api-key) | Header Auth | Claude: why it worked, Claude: write script, Claude: plan Stories |
| Airtable personal access token (Bearer) | Header Auth | Airtable: add ideas, Airtable: approved ideas, Airtable: save script, Airtable: save Story plan |
| Gmail (client account) | Gmail OAuth2 | Gmail: daily report, Gmail: Story plan |

## Setup

1. Download [`workflow.json`](workflow.json).
2. In n8n, create a new workflow, open the **⋯** menu and choose **Import from file**.
3. Open each step that is missing a credential and choose your own.
4. Open the **Settings** step and replace the sample company details, ids and limits.
5. Use the **Run by hand** trigger to start it once without waiting for the schedule.
6. Check the results, then switch the workflow on.

**What to prepare:** YouTube API key (Query Auth `key`), Apify token, Airtable token, Claude key, Gmail. Competitors, thresholds, voice and sample scripts are in **Settings**.

The workflow was built on n8n 2.50. It comes switched off, with sample company details and no saved credentials.

## Code and tests

| File | What is in it |
| --- | --- |
| [`workflow.json`](workflow.json) | The importable workflow (35 steps) |
| [`logic.js`](logic.js) | The functions inside the Code steps |
| [`test.js`](test.js) | 5 tests on fictional sample data, with mocked API answers |

```bash
npm install
npm test
```
