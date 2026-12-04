#!/usr/bin/env python3
"""Check a running feed; --expect-mdx also exercises its React/Astro renderers."""
import argparse
import re
import urllib.request
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from urllib.parse import urlparse


class FeedHTML(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.text = []
        self.scripts = 0
        self.islands = 0
        self.buttons = 0
        self.relative_urls = []

    def handle_starttag(self, tag, attrs):
        self.scripts += tag.lower() == 'script'
        self.islands += tag.lower() == 'astro-island'
        self.buttons += tag.lower() == 'button'
        for name, value in attrs:
            if name.lower() in ('href', 'src', 'poster') and value:
                if not urlparse(value).scheme:
                    self.relative_urls.append(value)

    def handle_data(self, data):
        self.text.append(data)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default='http://127.0.0.1:4321/feed.xml')
    parser.add_argument('--expect-mdx', action='store_true',
                        help='Require the local DEV draft to render its Callout and Counter in the first entry')
    args = parser.parse_args()
    with urllib.request.urlopen(args.url, timeout=30) as response:
        assert response.status == 200, f'Unexpected HTTP response: {response.status}'
        assert 'application/atom+xml' in response.headers.get('Content-Type', ''), 'Feed content type'
        document = ET.fromstring(response.read())
    ns = {'a': 'http://www.w3.org/2005/Atom'}
    assert document.tag == '{http://www.w3.org/2005/Atom}feed', 'Atom feed root'
    entries = document.findall('a:entry', ns)
    assert len(entries) == 10, f'Expected latest 10 entries, got {len(entries)}'
    rendered = []
    for entry in entries:
        title = entry.findtext('a:title', namespaces=ns)
        content = entry.find('a:content', ns)
        assert content is not None and content.get('type') == 'html', f'Missing full HTML: {title}'
        assert content.text and '<' in content.text, f'Empty rendered article: {title}'
        html = FeedHTML()
        html.feed(content.text)
        assert html.scripts == 0, f'Hydration scripts in feed: {title}'
        assert html.islands == 0, f'Browser-only island wrapper in feed: {title}'
        assert not html.relative_urls, f'Relative article URLs in {title}: {html.relative_urls}'
        rendered.append(html)
    if args.expect_mdx:
        first = entries[0]
        assert 'MDX example' in first.findtext('a:title', namespaces=ns), 'DEV draft must be first'
        text = ''.join(rendered[0].text)
        assert 'A reusable note' in text, 'Astro Callout did not render inside MDX feed entry'
        assert re.search(r'Count:\s*0', text), 'React Counter initial state did not render'
        assert 'Increment' in text and rendered[0].buttons, 'React Counter button did not render'
        alternate = first.find("a:link[@rel='alternate']", ns)
        assert first.findtext('a:id', namespaces=ns) == alternate.get('href'), 'New MDX Atom ID is canonical'
    print(f'Atom feed passes: {len(entries)} full articles, absolute HTML URLs, no hydration scripts.'
          + (' MDX Callout + React Counter rendered successfully.' if args.expect_mdx else ''))


if __name__ == '__main__':
    main()
