# Is the panel's Convex costing money?

Checked 18 Dec 2026. The panel and nearly every other app here keep their data in
Convex (`shiv-hardware-panel`). Bills are for the whole Convex team, which also has
GradeX, so a Convex invoice or warning email is not only about the panel. The email
names the project.

See the panel's use so far today and this month (reads only):

    npx convex deployment usage

1 to 18 Dec 2026: panel 144K calls, 8.4 GB database I/O, 3.0 GB egress; GradeX
1.79M calls, 19.3 GB, 25.2 GB and 24.6 GB-hours of action compute. At Convex's
pay-as-you-go prices that makes the panel about a tenth of the two together.

In a 74 minute log sample, the print server asking for jobs (`printJobs:claimNext`)
was 63% of calls but read almost nothing. The data read was mostly posting bills
from the queue, the day book and opening bills. `billWhatsApp:due`, asked every 30
seconds, was about 10%: the first place to trim if the panel ever grows costly.
