"""Public-source retrieval for the managed host; no credentials or paid search.
Discovery is not evidence. Only fetched readable source text may support claims.
"""
import argparse
import http.client
from html.parser import HTMLParser
import ipaddress
import json
import socket
import ssl
import sys
from urllib.parse import urlparse, urljoin, urlencode

MAX_BYTES = 2 * 1024 * 1024

def fetch(url):
    for _ in range(5):
        u = urlparse(url)
        if u.scheme != "https" or not u.hostname or u.username or u.password or u.port not in (None,443):
            raise ValueError("Only public HTTPS source pages are supported")
        host = u.hostname
        infos = socket.getaddrinfo(host,443,type=socket.SOCK_STREAM)
        addresses = list(dict.fromkeys(x[4][0] for x in infos))
        if not addresses or any(not ipaddress.ip_address(x).is_global for x in addresses):
            raise ValueError("Non-public source address")
        # Pin the actual resolved public address; don't let a second DNS lookup
        # or a redirect change the destination to a local/internal service.
        conn = http.client.HTTPSConnection(host,443,timeout=18,context=ssl.create_default_context())
        conn._create_connection = lambda _address, timeout=None, source_address=None: socket.create_connection((addresses[0],443),timeout,source_address)
        try:
            conn.request("GET",u.path or "/" if not u.query else (u.path or "/")+"?"+u.query,
                         headers={"User-Agent":"GenStudio public source reader/1.0","Accept":"text/html,application/json,text/plain,application/rss+xml","Accept-Encoding":"identity"})
            response=conn.getresponse()
            if response.status in (301,302,303,307,308):
                url=urljoin(url,response.getheader("Location") or "")
                continue
            if response.status!=200:
                raise ValueError("Source HTTP "+str(response.status))
            kind=response.getheader("Content-Type","").lower()
            if not any(t in kind for t in ("text/","json","xml")):
                raise ValueError("Source is not readable text")
            data=response.read(MAX_BYTES+1)
            if len(data)>MAX_BYTES:
                raise ValueError("Source exceeds read limit")
            charset="utf-8"
            if "charset=" in kind:
                charset=kind.split("charset=",1)[1].split(";",1)[0].strip('" ')
            return url,kind,data.decode(charset,errors="replace")
        finally:
            conn.close()
    raise ValueError("Too many source redirects")

class Text(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.skip=0
        self.parts=[]
    def handle_starttag(self,tag,attrs):
        if tag in ("script","style","noscript","template","svg"):
            self.skip+=1
        if not self.skip and tag in ("p","h1","h2","h3","li","article","section","br","div"):
            self.parts.append("\n")
    def handle_endtag(self,tag):
        if tag in ("script","style","noscript","template","svg") and self.skip:
            self.skip-=1
    def handle_data(self,data):
        if not self.skip:
            self.parts.append(data)

def read(url):
    actual,kind,body=fetch(url)
    if "html" in kind:
        parser=Text()
        parser.feed(body)
        body="\n".join(" ".join(x.split()) for x in "".join(parser.parts).splitlines() if x.strip())
    if len(body.strip())<150:
        raise ValueError("No substantial readable source text")
    # Never describe a truncated source as fully read.
    if len(body)>180000:
        raise ValueError("Readable source exceeds context bound; use a narrower primary source")
    return {"ok":True,"url":actual,"text":body}

def search(query,days=7):
    if not isinstance(query,str) or not 3<=len(query)<=300 or not 1<=days<=90:
        raise ValueError("Invalid public news query")
    params={"query":query,"mode":"artlist","format":"json","maxrecords":30,"timespan":str(days)+"d","sort":"datedesc"}
    _,_,body=fetch("https://api.gdeltproject.org/api/v2/doc/doc?"+urlencode(params))
    records=json.loads(body).get("articles")
    if not isinstance(records,list):
        raise ValueError("News discovery unavailable")
    return {"ok":True,"discovery_only":True,"results":[{k:a.get(k) for k in ("url","title","seendate","domain","language")} for a in records if isinstance(a,dict) and str(a.get("url","")).startswith("https://")]}

def main():
    req=json.load(sys.stdin)
    try:
        result=search(req["query"],req.get("days",7)) if req["operation"]=="search" else read(req["url"]) if req["operation"]=="read" else {"ok":False}
    except (OSError,ValueError,KeyError,TypeError,http.client.HTTPException) as exc:
        result={"ok":False,"error":str(exc)[:200]}
    print(json.dumps(result,ensure_ascii=False))
if __name__=="__main__":
    main()
