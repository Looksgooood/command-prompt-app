# Deploy Santa Buddy to 360kbserver

Target folder on the server:

`C:\Users\Carrick\utbildning\santa\`

## Build (on this machine / in Grok)

```bash
npm install
npm run build
```

Copy **everything inside** `dist/` into `C:\Users\Carrick\utbildning\santa\`.

## Nginx

Add `deploy/nginx-santa.conf` to the site that already serves interactive physics learning, then reload nginx.

Open: `http://192.168.68.58/santa/`
