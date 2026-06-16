import re
import time
import logging
import requests
import xml.etree.ElementTree as ET
from flask import Flask, render_template, jsonify, request
from bs4 import BeautifulSoup

app = Flask(__name__)

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

# In-memory cache
cache = {
    "data": None,
    "last_fetched": 0
}
CACHE_DURATION = 3600  # 1 hour in seconds

def enrich_html_and_extract_items(content_html):
    """
    Parses the feed content HTML, enriches anchor tags to open in new tabs,
    and splits the content by <h3> headers into distinct update items.
    """
    if not content_html:
        return []
        
    soup = BeautifulSoup(content_html, 'html.parser')
    
    # Process links to be absolute and open in new tab
    for a in soup.find_all('a'):
        href = a.get('href', '')
        if href.startswith('/'):
            a['href'] = 'https://docs.cloud.google.com' + href
        a['target'] = '_blank'
        a['rel'] = 'noopener noreferrer'
        
    items = []
    current_type = None
    current_elements = []
    
    # Iterate through top-level elements of the parsed HTML
    # We use contents to iterate over the immediate children
    for element in soup.contents:
        if element.name == 'h3':
            # Save the previous item before starting a new one
            if current_type and current_elements:
                item_soup = BeautifulSoup('', 'html.parser')
                for el in current_elements:
                    # Copy elements
                    item_soup.append(BeautifulSoup(str(el), 'html.parser'))
                
                plain_text = item_soup.get_text().strip()
                plain_text = re.sub(r'\s+', ' ', plain_text)
                
                items.append({
                    "type": current_type,
                    "html": str(item_soup).strip(),
                    "text": plain_text
                })
            
            current_type = element.get_text().strip()
            current_elements = []
        else:
            if current_type is not None:
                current_elements.append(element)
                
    # Save the last item
    if current_type and current_elements:
        item_soup = BeautifulSoup('', 'html.parser')
        for el in current_elements:
            item_soup.append(BeautifulSoup(str(el), 'html.parser'))
            
        plain_text = item_soup.get_text().strip()
        plain_text = re.sub(r'\s+', ' ', plain_text)
        
        items.append({
            "type": current_type,
            "html": str(item_soup).strip(),
            "text": plain_text
        })
        
    # Fallback if no h3 was found
    html_str = str(soup).strip()
    if not items and html_str:
        plain_text = soup.get_text().strip()
        plain_text = re.sub(r'\s+', ' ', plain_text)
        items.append({
            "type": "General",
            "html": html_str,
            "text": plain_text
        })
        
    return items

def fetch_and_parse_feed():
    """
    Fetches the BigQuery Atom feed and parses it into a structured list of updates.
    """
    logger.info(f"Fetching feed from {FEED_URL}...")
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    }
    response = requests.get(FEED_URL, headers=headers, timeout=15)
    response.raise_for_status()
    
    # Parse XML
    root = ET.fromstring(response.content)
    
    # Atom XML namespace
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    
    parsed_entries = []
    
    for entry in root.findall('atom:entry', ns):
        # Extract title (which is the date, e.g., "June 15, 2026")
        title_el = entry.find('atom:title', ns)
        date_str = title_el.text.strip() if title_el is not None else "Unknown Date"
        
        # Extract alternate link
        link_el = entry.find("atom:link[@rel='alternate']", ns)
        link_url = ""
        if link_el is not None:
            link_url = link_el.get('href', '')
        else:
            # Fallback link
            link_url = "https://docs.cloud.google.com/bigquery/docs/release-notes"
            
        # Extract content HTML
        content_el = entry.find('atom:content', ns)
        content_html = content_el.text if content_el is not None else ""
        
        # Extract individual updates from this date's content
        update_items = enrich_html_and_extract_items(content_html)
        
        for item in update_items:
            # We create a unique ID for each update using the date and type
            # (which can be used for deep linking or selection)
            clean_type = re.sub(r'[^a-zA-Z0-9]', '', item["type"])
            clean_date = re.sub(r'[^a-zA-Z0-9]', '_', date_str)
            update_id = f"{clean_date}_{clean_type}_{len(parsed_entries)}"
            
            parsed_entries.append({
                "id": update_id,
                "date": date_str,
                "type": item["type"],
                "html": item["html"],
                "text": item["text"],
                "link": link_url
            })
            
    return parsed_entries

@app.route('/')
def home():
    return render_template('index.html')

@app.route('/api/notes')
def get_notes():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    current_time = time.time()
    
    if force_refresh or not cache["data"] or (current_time - cache["last_fetched"] > CACHE_DURATION):
        try:
            cache["data"] = fetch_and_parse_feed()
            cache["last_fetched"] = current_time
            logger.info("Successfully refreshed feed cache.")
        except Exception as e:
            logger.error(f"Error fetching or parsing feed: {str(e)}")
            # If we have stale cache, return it with a warning. Otherwise return error
            if cache["data"]:
                return jsonify({
                    "status": "warning",
                    "message": f"Failed to refresh feed: {str(e)}. Displaying cached data.",
                    "notes": cache["data"],
                    "last_updated": cache["last_fetched"]
                })
            else:
                return jsonify({
                    "status": "error",
                    "message": f"Failed to fetch feed: {str(e)}"
                }), 500
                
    return jsonify({
        "status": "success",
        "notes": cache["data"],
        "last_updated": cache["last_fetched"]
    })

if __name__ == '__main__':
    # Running locally
    app.run(debug=True, host='127.0.0.1', port=5000)
