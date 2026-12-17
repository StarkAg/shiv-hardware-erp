# Session log, 16 Dec 2026: voucher queue (shop PC)

The owner's messages and Claude's replies in this session, kept up to date after
each reply (owner: "save all chats in this session, in a .md and git push",
"do always", "keep it uptodate"). Phone numbers and ID numbers are left out:
this repo is public.

---

## 1. "start voucher quuee"

**Claude:** Could not tell what "voucher queue" meant from an empty folder; asked
where it lives.

## 2. "in shiv erp"

**Claude:** Found `Desktop\Code_Play\shiv-hardware-erp`, moved the session there,
ran `npm run sync` (main up to date; hp has an old `package.json` change, mac an
uncommitted `qr-only.png`), and listed the queue: 26 slips (34 photos). 4 held
from before with unanswered questions on the Review screen (1577 and 1591 are the
11/12 and 12/12 registers, 1578+1579 a no-name goods return, 1580 the Mahesh
Prasad statement); 22 new from 14 Dec (1604 to 1632). Asked whether to post them.

## 3. "Yes, post them"

**Claude:** Opened the live progress page, read photos 1604 to 1620, then hit the
usage limit before posting anything. Saved its readings and reported where it
stopped.

## 4. "do the voucher queue"

**Claude:** Read the rest (1621 to 1632) and the 5 new slips uploaded on 16 Dec
(1633 to 1641), checked every party and amount in the books, and posted one at a
time, dry run first.

Posted:

| Bill | Party | Entry |
|---|---|---|
| 1415 | Shubham Agency | Purchase 16,554, invoice 4171, 13/12 |
| 1416 | Anand Hardware & Tools | Payment 14,110 cash, 13/12 |
| 1417 | Mahadev Sales | Goods received, mica 8221-MW 10 pc, unpriced, 13/12 |
| 1418, 1429 | Pappu Jee, Naisarai | Receipt 10,000 cash; return slip 85 unpriced, 13/12 |
| 1419 | Dyanand Sharma, Chatak | Receipt 12,000 online 13/12 (his 12,000 O/A of 12/12) |
| 1420, 1427 | Vinod Kumar, Patratu | Advance 2,000 (12/12); sale 4,785 after the 10,920 shortage, 2,785 paid (13/12) |
| 1421, 1422, 1428 | Vinayka Tractors | Sale 3,990 (11/12), paid 2,000 + 1,990 online (13/12) |
| 1426 | Sandeep Bediya, order 837 | Sale 7,500, 5,500 paid 13/12 + advance 2,000 |
| 1425 | Muzammil Ji, Rmg (new) | Sale 1,280 paid cash |
| 1423, 1424 | No Name | 200 online (13/12); 660 cash (12/12) |
| Q-21 | Yudhisthir Prasad, Chattar (new) | Quotation 5,21,130 (no date, payment or O/A) |
| Q-22 | Dildar Hussain, Ghutwa (new) | Quotation 22,093 (same) |

Also: 1639 (Vinod's shortage price sheet) attached to BILL-1427; 1641, a second
photo of slip 49 already on BILL-1409, put in the trash. The 11/12, 12/12 and
13/12 register photos saved in `Code_Play\register-photos\`.

13/12 register check: Mahadev mica, Anand 14,110, Pappu GR, Pappu 10,000 and
Dayanand 12,000 are in the books. Mismatch: register Kapil Prasad 10,530, slip
11,700 paid online. Held: Ratan Mama 7,890. On a slip, not on the register:
Pramod Singh 16,030, Vinayka 3,990 online.

Held, with questions on the Review screen (https://shivhardware-voucher.vercel.app):

- 1604 Pramod Singh, RMG: 16,030 paid 13/12; the slip says 1,382 where BILL-882 is 4,146.
- 1605+1606 no name: goods return 15,027, 11,301 paid back 12/12. Whose?
- 1607 no name: bill 3,726 set against that return. Same customer?
- 1613+1614 Dayanand Prasad, Ramgarh College: 10,987 online. Dyanand Sharma or new?
- 1621 Pappu Bhaiya, Rmg: 52,000 paid 12/12. Pappu Jee, RMG or new?
- 1623+1624 Kapil Prasad: 11,700 on the slip against 10,530 on the register.
- 1630, 1631 Ratan Mama, Barkakana: Ratan Agarwal Ji? Sale 7,890 (24/5) and receipt (13/12).
- 1620: the 13/12 register, until Kapil and Ratan are settled.

Queue stage after posting: 13 slips left (17 photos).

## 5. "save all chats in this session, in a .md and git push" / "do always" / "keep it uptodate"

**Claude:** Wrote this file, added the rule to `AGENTS.md` (every session keeps
its log in `docs/sessions/` and pushes it after each reply), and pushed both.

Pushed as c27c2fa. The shop PC's checkout had been switched to another session's
branch (feat/editable-door-sizes) in the meantime, so the commit was made on main
through a separate worktree and taken back off that branch, its work untouched.

## 6. "whsta left ask me"

**Claude:** Checked the Review screen (no answers yet), sent the held photos,
and found that 1578+1579 and 1605+1606 are two photos of the same paper (no-name
return slips 31-32). Mahesh Prasad's statement (1580) says 30,847 against 20,279
in the books; the gap is exactly his two slips of 26/2 (4,332) and 10/4 (6,236).
The question dialog was closed, so the questions were asked in the chat instead.

## 7. "do voucher quee"

**Claude:** Another session had already done a second pass this morning (log in
`2026-12-17-voucher-queue.md`): every slip left is held with a question, none
answered yet. Put in the trash what the house rules settle: 1578+1579 (same paper
as 1605+1606) and the 11/12 and 12/12 register pages 1577 and 1591 (all lines in
the books, photos saved). Asked the owner the held questions in the chat.
Queue stage: 15 slips left (23 photos).

## 8. "ask me quations one by one"

**Claude:** Asking the held questions one at a time, photos first. Question 1:
whose is the no-name return of slips 31-32 and bill 29 (1605+1606, 1607)?

## 9. "later match it by 480 bf to find it" / "like maybe 480 bill not yet posted"

**Claude:** Searched every customer's balance just before 12/12 and now: no one
stood at 480. The only 480 left on a bill is Krishna Kumar Mahto Jee, Dulmi:
slip 41 of 12/12 (BILL-1406), 3,080, 2,600 paid, 480 left; then a receipt of 480
on 16/12 (BILL-1414, no photo). Asked whether the no-name return (slips 29, 31-32)
is his; if it is, the 480 receipt of 16/12 would count the 480 twice.

## 10. "its fine just post it gr and that bill to wb"

**Claude:** Posted to WB on 12/12: goods return BILL-1455 (15,027, slips 31-32)
and sale BILL-1456 (3,726, slip 29, paid in full as every WB sale is). The
11,301 paid back in cash is not a separate entry: the queue tool will not post
a payment to a customer account, and earlier WB returns were left the same way
(WB now 31,012 in its favour). Question 2 asked: Mahesh Prasad's statement.

## 11. (screenshot of SAL-0920, BILL-1454, No Name, slip 48) "see if number there match with contact or save like WB-8709964141"

**Claude:** The phone on slip 48 is on two accounts: Soni Singh Jee, Punjabi
Mohalla (3 bills, 9-12 Dec) and Ravinder Singh Ji, Ramgarh (no bills). Asked
which; proposed Soni Singh. Wrote the new rule into `docs/post-all.md`: a
no-name slip whose phone is on no account goes to a new account WB-<phone>.

## 12. "Move to Soni Singh"

**Claude:** Moved BILL-1454 (slip 48, 2,780 paid online 14/12) from No Name to
Soni Singh Jee, Punjabi Mohalla with `cliBooks:setParty`; read back, balance 0.
Back to question 2 (Mahesh Prasad's statement).

## 13. "Post both" / "i want fast potsings"

**Claude:** Posted Mahesh Prasad Ji, Banji: sale BILL-1457 4,332 (26/2/26) and
BILL-1458 6,236 (10/4/26), on account, statement attached; he owes 30,847 as his
statement says. From here: short questions, post straight on the answer.

## 14. (screenshot of Pramod Singh Ji, RMG: G/R 2,764 BILL-1430 on 16/12, closing 16,030) "see"

**Claude:** The 2,764 return makes 4,146 into the slip's 1,382, so posted the
receipt: BILL-1459, 16,030 cash 13/12 (slip 47). Balance 0. Next: question 4.

## 15. "show bill too" / "dayanand Sway ji, ramgarhcolledhe"

**Claude:** Showed slips 92-93. Posted BILL-1460 to a new account Dayanand Sway
Ji, Ramgarh College: 10,987 paid online 13/12. Next: question 5, Pappu Bhaiya.

## 16. "New account" / "always send the posting to bg just ask me fast"

**Claude:** Posted BILL-1461 to a new account Pappu Bhaiya Jee, Rmg: 52,098 - 98
= 52,000 paid cash 12/12 (first try hit a network error, nothing saved, retried).
Postings now run in the background while the next question is asked. Asked
question 6: Kapil Prasad, slip 11,700 against register 10,530.

## 17. (SAL-0924 row, 52,000) "see show 98 as separte line like adjusted"

**Claude:** BILL-1461 set to 52,098 with 52,000 paid (`books price`), and the 98
posted as its own Discount line on 12/12, "Adjusted: 52,098 less 98"
(`books discount`). Balance 0. Asked whether every bill's knock-off should show
that way (a change to how bills are saved).

## 18. "do in all ledgers" / "ask me bills" / "a) Go by the slip ... u correct pls note fo future"

**Claude:** The Adjusted-line change for all ledgers went to its own session.
Kapil Prasad, Chitarpur: posted from slips 40-41 on 13/12, sale 2,256, goods
return 1,086, receipt 11,700 online. Wrote the rule into `docs/voucher-queue.md`:
when the register shows only the B/F and the slip works out the full sum, go by
the slip.

## 19. "New account" (Ratan Mama)

**Claude:** Kapil Prasad posted on 13/12: sale BILL-1462 2,256, return BILL-1463
1,086, receipt BILL-1464 11,700 online; balance 0 (the first try passed an empty
account name and saved nothing). Ratan Mama Jee, Barkakana, new account: sale
BILL-1465 7,890 (24/5/26, order 866) and receipt BILL-1466 7,890 cash 13/12;
balance 0. The 13/12 register page (1653) put in the trash. Asked question 8:
slip 71, no name, 10 DDLNT doors at 170 or 220.

## 20. "a) Quotation ... but it has sum mistake always flag it, note in rules voucher flow"

**Claude:** Slip 71 at 170 adds to 36,587, written 36,857 (270 more); at 220 it
adds up (47,351). Posted as a quotation of 36,587 on a new WB-<phone> account,
both figures in the note. Rule written into `docs/voucher-queue.md`: add up every
slip and always flag a sum mistake. Asked question 9: Karan Mahto, Kedla Gosi.

## 21. "a) 1,00,000 in cash, collected at Kedla ... try to post on our own"

**Claude:** Posted on its own from here, flagging sums:
- Karan Mahto Ji, Kedla Gosi: sale BILL-1467 2,80,898 + 2 = 2,80,900, 1,10,900
  cash (1,00,000 at Kedla + 10,900), receipt BILL-1468 1,70,000 online, 14/12;
  balance 0. Page 2 adds to 20 less than written (one line 175, likely 195).
- Sanjay Verma Ji, Gola (new): quotation Q-24, Signature 54,070 (Gattani
  52,146 in the note); both add up.
- No-name slips 03-04: quotation Q-25, 1,58,356; adds up.
- Sanjay Kumar Jee, Gopi Nagar: sale BILL-1469 18,876 less 876 (759 Sunmica
  diff + 2 + 115 let off) = 18,000, 16,000 paid cash 16/12, 2,000 left owed.
- Two quotations posted at once both took Q-24; renumbered the second Q-25 and
  wrote "quotations one at a time" into `docs/voucher-queue.md`.

Queue stage: 0 slips left.

## 22. "do" (put BILL-1461 back, deploy Convex and Khata)

**Claude:** The Adjusted-line session finished the code (fd9a0ac on main).
BILL-1461 put back to the plain bill (goods 52,098, discount 98, total 52,000,
paid 52,000) and the separate Discount voucher of 98 binned; Pappu Bhaiya's
balance 0. (The repost was first refused as stale; resent with the voucher's
current revision.) Khata deploy started. The Convex deploy was not run: its
check refuses because another session has uncommitted files in the main
checkout and hp and the Mac each hold one old non-Convex file, and the
override was blocked as needing the owner's own hand.

## 23. "do voucher que"

**Claude:** The queue is empty: 0 slips, 0 questions open. (The Adjusted-line
session reports it had already deployed Convex at 70ecfc9, so the Adjusted line
is live; my earlier note that Convex was not deployed was out of date.)

## 24. "its all posted?"

**Claude:** Yes: queue empty, nothing held. Three things posted on Claude's own
reading, to check: Sanjay Kumar's last 2,000 left owed; the 11,301 cash paid back
to WB not a separate entry; Karan Mahto's page 2 adds to 20 less than written.
