---
title: "Microsoft Exchange Zero-Day Exploited in Attacks — No Patch Yet"
seo_title: "Microsoft Exchange Zero-Day Exploited — No Patch Yet"
seo_description: "Microsoft says a critical Exchange Server zero-day (CVE-2026-145693, CVSS 9.3) is being exploited. No patch yet — only emergency mitigation protects OWA users."
seo_keywords:
  - "Exchange zero-day"
  - "CVE-2026-145693"
  - "Microsoft Exchange"
  - "OWA XSS flaw"
  - "Exchange Server SE"
  - "CISA KEV"
  - "OWA security"
  - "zero-day patch"
category: "Technology"
slug: "microsoft-exchange-zero-day-cve-2026-145693"
featured_image_url: "https://live.staticflickr.com/4093/4771120904_7e4bcd8ebf.jpg"
featured_image_alt: "A phishing email warning illustration, representing the malicious email at the heart of the Exchange zero-day attack"
image_credit: "luc legay, CC BY-SA 2.0, via Flickr / Openverse"
author_name: "NewsPulse AI Desk"
---

Microsoft has confirmed that attackers are already exploiting a critical zero-day vulnerability in on-premises Exchange Server — and there is still no patch. The flaw, tracked as CVE-2026-145693, lets an unauthenticated attacker hijack a user's Outlook Web Access (OWA) session simply by sending a specially crafted email. Microsoft disclosed the vulnerability on Sunday 6 December 2026, and its advisory states plainly: "Exploitation has been detected."

Crucially for administrators planning this week's work: Microsoft's 8 December Patch Tuesday update (KB5133455) does **not** fix CVE-2026-145693. The only defence available right now is an emergency mitigation — the same one issued for a similar flaw in May. Microsoft says it is working on a permanent security update, but it has given no release date.

## How the attack works

CVE-2026-145693 is a cross-site scripting (XSS) vulnerability in Exchange's webmail interface, rated 9.3 out of 10 on the CVSS severity scale. It requires no account and no prior access to the target server.

An attacker sends a specially crafted email to a mailbox on an affected Exchange server. If the recipient opens that message in Outlook on the web and certain interaction conditions are met, arbitrary JavaScript runs in the victim's browser session. From there, the attacker can read the victim's email and send messages in their name.

That makes the flaw a direct route to business email compromise: an attacker who controls a trusted employee's mailbox can impersonate them in internal and external communications, harvest sensitive corporate data from their inbox, or use the compromised account as a foothold for deeper access to the network. Microsoft has not named any victims, sectors or threat actors, and has given no details about the nature of the attacks it has detected.

## Who is affected

The vulnerability affects **all update levels of Exchange Server Subscription Edition (SE)** running on-premises. Exchange Online is **not** affected.

Exchange Server 2016 and 2019 are also vulnerable — but both versions are out of support, and Microsoft says they "should be considered permanently vulnerable." No fix is planned for them, so organisations still running those versions need to treat their OWA exposure as a permanent risk and prioritise migration.

The scale of the exposure is large. Security researchers at Censys counted roughly 212,000 publicly exposed OWA services as of 7 December. Separately, the threat-monitoring organisation Shadowserver is tracking nearly 5,000 Exchange instances exposed online that remain vulnerable to the May flaw — most of them in Europe (2,148) and North America (1,553) — a rough proxy for how many servers may also be exposed to this new one.

## The CISA deadline is Thursday — but it is a mitigation deadline, not a patch

On 7 December, the US Cybersecurity and Infrastructure Security Agency (CISA) added CVE-2026-145693 to its Known Exploited Vulnerabilities (KEV) catalog, with a remediation deadline of **Thursday 10 December 2026**. Federal civilian agencies must act by that date — but the deadline covers applying the emergency mitigation, not installing a patch, because no patch exists yet.

The urgency is not new for Exchange. CISA has flagged 20 Exchange Server vulnerabilities as actively exploited over the last five years, 14 of which were also abused by ransomware gangs.

## The only defence: a mitigation borrowed from May

The emergency mitigation for CVE-2026-145693 is identical to the one Microsoft issued for CVE-2026-42897, a similar OWA XSS flaw exploited as a zero-day in May 2026. Microsoft is simply re-enabling the same protection, known as mitigation M2.1.0.

For most administrators, the fix should arrive automatically. The Exchange Emergency Mitigation (EM) Service applies it on Exchange SE servers running the June 2026 update or later, and Microsoft confirmed on 7 December that the updated EM definition file has now propagated. Servers that still have the May mitigation in place are already protected.

But there are three catches administrators should check today:

1. **If you disabled the May mitigation, re-enable it.** Some administrators blocked the mitigation after the July update because of its side effects. Those servers are exposed again and need the mitigation switched back on. If the EM Service is currently disabled, Microsoft recommends enabling it right away.
2. **If you ran the mitigation tool early, run it again.** The first version of the Exchange On-premises Mitigation Tool (EOMT) skipped fully patched SE servers, apparently assuming the May fix already covered them. Microsoft has now fully updated EOMT, so administrators who used the early version must download it again and re-run it with the December CVE ID (`.\EOMT.ps1 -CVE "CVE-2026-145693"`).
3. **Verify it actually applied.** Use the Exchange Health Checker script to confirm the mitigation is in place, rather than assuming the automatic rollout reached your servers — the EM Service definition was still rolling out on 7 December.

Administrators in air-gapped or disconnected environments that cannot use the EM Service can apply the same mitigation manually with the latest EOMT via an elevated Exchange Management Shell.

## The mitigation has side effects — and one blind spot

The emergency mitigation works by applying a Content Security Policy (CSP) to OWA, and that comes with trade-offs Microsoft has documented:

- **OWA calendar printing stops working.** The workaround is to copy the data, take a screenshot, or use the Outlook desktop client.
- **Inline images may not display** in the OWA reading pane. Users should send images as attachments or use the desktop client.
- **Published calendars may fail** with an HTTP 500 error.
- **Monitoring alerts may fire.** The OWACalendar.Proxy health set may show as unhealthy once the mitigation is in effect; Microsoft advises ignoring those alerts until the fix arrives and the mitigation is removed.

There is also a hard limitation: the mitigation **does not protect OWA sessions opened in Internet Explorer or Microsoft Edge running in Internet Explorer mode**, because those browsers do not support the CSP protection it relies on.

## Why this flaw is familiar — and dangerous

The May predecessor, CVE-2026-42897, was exploited by Russia-aligned threat actor TA488 (also tracked as Void Blizzard), which used it to plant a browser implant that kept access to victims' mailboxes even after password resets. That history is a warning: session hijacking through OWA does not necessarily end when a password is changed, so administrators should also review OWA and mailbox audit logs for unexpected access or sent items, and reset sessions for high-value users.

The reuse of the same mitigation also underlines how quickly OWA-rendering bugs can recur. As one security researcher told Dark Reading, webmail on internet-facing servers is "a standing attack surface" — and with more than 200,000 OWA services publicly exposed, attackers have no shortage of targets while the patch is still in development.

## What to do now

**For Exchange administrators:** confirm the emergency mitigation is applied on every SE server, re-run the updated EOMT if you used the early version, re-enable the mitigation if it was blocked after July, and check audit logs for suspicious mailbox activity. Plan for the permanent security update when Microsoft announces it — and if you are still on Exchange 2016 or 2019, treat OWA as exposed, restrict external access where possible, and prioritise migration.

**For everyone else:** the attack starts with an email, so treat unexpected messages with caution — especially ones that urge you to click or interact. But the real fix here is on the server side: no amount of user vigilance substitutes for the mitigation, and the patch, when it comes, will need to be installed promptly.

## Frequently asked questions

### Is Exchange Online affected by CVE-2026-145693?

No. Microsoft says Exchange Online is not impacted. The vulnerability affects on-premises Exchange Server Subscription Edition, at all update levels.

### Did Patch Tuesday fix the Exchange zero-day?

No. Microsoft's 8 December Patch Tuesday update (KB5133455) does not fix CVE-2026-145693. There is still no permanent patch; the only available defence is the emergency mitigation reused from May's CVE-2026-42897.

### What is the CISA deadline for CVE-2026-145693?

CISA added the flaw to its Known Exploited Vulnerabilities catalog on 7 December, with a remediation deadline of Thursday 10 December 2026. That is a deadline to apply the mitigation — not a patch release date.

### Are Exchange 2016 and 2019 getting a patch?

No. Both versions are out of support and Microsoft says they should be considered permanently vulnerable. Organisations still running them should restrict OWA exposure and prioritise migration.

### How do I know if my server is mitigated?

If the Exchange Emergency Mitigation Service is enabled and your server runs the June 2026 update or later, the mitigation should apply automatically. Verify with the Exchange Health Checker script, which reports on applied mitigations, or check applied mitigations in the EM Service documentation.

## Sources

- Microsoft warns of Exchange Server zero-day exploited in attacks — BleepingComputer — https://www.bleepingcomputer.com/news/security/microsoft-warns-of-exchange-server-zero-day-exploited-in-attacks/
- Attackers Exploit Critical Microsoft Exchange Zero-Day Flaw — Dark Reading — https://www.darkreading.com/vulnerabilities-threats/attackers-critical-microsoft-exchange-zero-day
- Addressing the Exchange Server December 2026 vulnerability CVE-2026-145693 — Microsoft Tech Community — https://techcommunity.microsoft.com/blog/exchange/addressing-the-exchange-server-december-2026-vulnerability-cve-2026-145693/4579588
