"""Fixed HTTPS source endpoints with public DNS pinning.

The public-address check adapts the one in Scrape-it's network.py.
"""

import asyncio
import ipaddress
import json
import socket
from time import monotonic
from urllib.parse import urlsplit

import httpx

from . import config

USER_AGENT = "Wordme/0.1 (personal vocabulary trainer)"
MAX_BYTES = 1024 * 1024

HOSTS = {"dictionary": "api.dictionaryapi.dev", "wiktionary": "en.wiktionary.org", "datamuse": "api.datamuse.com"}
NEXT_REQUEST = {}


def permitted_path(source, path):
    if source == "datamuse":
        return bool(config.datamuse() and path == urlsplit(config.datamuse()).path)
    if source == "dictionary":
        target = config.dictionary()
        prefix = urlsplit(target).path.rstrip("/") + "/" if target else ""
        return bool(prefix and path.startswith(prefix) and "/" not in path[len(prefix):])
    api = config.wiktionary_api()
    wiki = config.wiktionary()
    return bool((api and path == urlsplit(api).path) or (wiki and path.startswith("/api/rest_v1/page/definition/")
                and "/" not in path.removeprefix("/api/rest_v1/page/definition/")))


class SourceError(Exception):
    def __init__(self, code, retryable):
        super().__init__(code)
        self.code = code
        self.retryable = retryable


def public_addresses(host):
    records = socket.getaddrinfo(host, 443, family=socket.AF_INET, type=socket.SOCK_STREAM)
    addresses = tuple(dict.fromkeys(record[4][0] for record in records))
    if not addresses or any(
        (not (ip := ipaddress.ip_address(address)).is_global) or ip.is_multicast or ip.is_reserved
        for address in addresses
    ):
        raise SourceError("blocked-address", False)
    return addresses


async def fetch_json(client, source, url):
    expected = HOSTS.get(source)
    if not expected or not config.enabled(source) or not config.allowed(expected) or not url:
        raise SourceError("source-unavailable", False)
    parts = urlsplit(url)
    if parts.scheme != "https" or parts.netloc != expected or not permitted_path(source, parts.path):
        raise SourceError("blocked-url", False)
    retries = config.number("SCRAPE_MAX_RETRIES", 1, 0, 3)
    delay = config.number("SCRAPE_REQUEST_DELAY_SECONDS", 0, 0, 30, float)
    for attempt in range(retries + 1):
        while delay:
            wait = NEXT_REQUEST.get(expected, 0) - monotonic()
            if wait <= 0:
                NEXT_REQUEST[expected] = monotonic() + delay
                break
            await asyncio.sleep(wait)
        try:
            return await _fetch(client, expected, url)
        except SourceError as exc:
            if attempt == retries or not exc.retryable or exc.code == "rate-limited":
                raise
            await asyncio.sleep(min(1.0, 0.2 * 2 ** attempt))


async def _fetch(client, expected, url):
    try:
        async with asyncio.timeout(config.number("SCRAPE_TIMEOUT_SECONDS", 6, 1, 90, float)):
            addresses = await asyncio.to_thread(public_addresses, expected)
            # Use a standalone connection so providers sharing an IP cannot reuse the TLS connection.
            destination = httpx.URL(url).copy_with(host=addresses[0])
            async with client.stream(
                "GET", destination, headers={"Host": expected, "User-Agent": USER_AGENT},
                extensions={"sni_hostname": expected}, follow_redirects=False,
            ) as result:
                if result.status_code == 404:
                    return None
                if 300 <= result.status_code < 400:
                    raise SourceError("blocked-redirect", False)
                if not result.is_success:
                    raise SourceError("rate-limited" if result.status_code == 429 else "upstream-error",
                                      result.status_code == 429 or result.status_code >= 500)
                body = bytearray()
                async for chunk in result.aiter_bytes():
                    body.extend(chunk)
                    if len(body) > MAX_BYTES:
                        raise SourceError("response-too-large", False)
                return json.loads(body)
    except (httpx.HTTPError, TimeoutError, OSError) as exc:
        raise SourceError("unreachable", True) from exc
    except (ValueError, UnicodeError) as exc:
        raise SourceError("invalid-response", True) from exc
