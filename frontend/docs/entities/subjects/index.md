## Browse subjects

Open **Subjects** on a connection. A subject is a message’s destination, such as
`orders.created`.

### Core NATS

Enter `orders.created` for one subject or `orders.>` for subjects under
`orders`. Select **Sample (2 s)** to see which carried traffic during that
window. To sample all subjects, enter `>` if your account permits it.

**Watch live messages** opens or resumes the connection’s Messages card. Only
the selected subject or pattern is active. Previous messages and the search
stay in place. Other favorites stay saved and paused.

### JetStream

Select a subject and choose **Read from JetStream** for a matching stream. The
stream may have no stored messages for that subject. To browse what a stream
retained, expand its subject pattern. Large lists can be incomplete, and
streams without configured subjects contribute no rows.

A new Stream Messages card opens with the latest matches. For the last one,
open **Filters** and set **Message count** to `1`. To read forward from a stream
sequence number or a local time, choose **Start sequence** or **Start time** and
use a positive count. NUI reads the messages with the JetStream Get Message API.

If a stream changes subject names, **Browse stored subjects** shows the names
used for storage.

### Find a subject

**Find in results** searches the subjects and streams already listed. Narrowing
the search reveals matching subjects inside their folders. **Refresh** reloads
JetStream subjects.

To trace a reply, open **Filters**, turn on **Include internal subjects**, then
sample `_INBOX.>` while sending the request. This setting also shows NATS system
messages (`$SYS`) and JetStream traffic (`$JS`).

A live sample opens a Core NATS subscription. If it matches a request with no
responder, the caller may wait until its request times out.
