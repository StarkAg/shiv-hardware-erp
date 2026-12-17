# Adding a photo to the voucher queue from this PC

Owner, 17 Dec 2026: "make a way to directly add pics from here". A bill photo
the owner sends in a Claude chat, or saves from WhatsApp, goes into the voucher
queue without the Scan app:

    npm run queue -- add "C:\Users\Stark\Downloads\WhatsApp Image ....jpeg"          dry run
    npm run queue -- add "<file 1>" "<file 2>" --yes                                  in, as one slip

- The photos of one command are one slip (one bill group). A second bill is a
  second command.
- It does what the Scan app does: uploads the file and calls `voucherInbox:add`,
  as this PC's trusted device. It prints the queue numbers it got.
- A photo pasted into a Claude chat is saved on this PC too (WhatsApp Desktop
  saves to Downloads). Claude finds it by its name or size.
- From there it is like any queue photo: `post`, `attach --to <bill>`, or
  `discard`.

First use: the newer shot of Sanjay Kumar Jee's slips 65/66/70, with 17/12 under
the last 2,000, went in as 1694 and onto receipt 1470.
