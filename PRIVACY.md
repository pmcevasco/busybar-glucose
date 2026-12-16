# Privacy

Glucose runs entirely on your BUSY Bar. Its author receives no data: there is no server, analytics or tracking.

- **What it sends, and where:** your LibreLinkUp email and password, and then a session token, go over HTTPS to
  Abbott's LibreLinkUp servers (`*.libreview.io`). Nothing is sent anywhere else. Abbott's own privacy policy applies there.
- **What it receives:** the first name and glucose readings of the person shown. Readings stay in memory and are gone when the app closes.
- **What it stores on the bar:** your settings, including the email and password, plus the session token and that first name.
  They are **not encrypted**: anyone with USB access to the bar, or its local API password, can read them.
- **How to erase it:** clear the email and password in the app's settings, then open the app once: it deletes the saved session. Change the LibreLinkUp password
  if you give the bar away or lose it.
