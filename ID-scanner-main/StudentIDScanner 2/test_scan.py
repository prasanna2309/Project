import urllib.request, json

# Add test student
url = 'http://127.0.0.1:5000/api/add_student'
data = json.dumps({'admission_no': 'TEST123', 'register_no': 'REG001', 'name': 'Test Student'}).encode()
req = urllib.request.Request(url, data=data, headers={'Content-Type':'application/json'})
try:
    resp = urllib.request.urlopen(req)
    print('ADD STATUS', resp.getcode())
    print(resp.read().decode())
except Exception as e:
    print('ADD ERROR', e)

# Scan barcode text
url2 = 'http://127.0.0.1:5000/api/scan_barcode_text'
data2 = json.dumps({'barcode': 'TEST123'}).encode()
req2 = urllib.request.Request(url2, data=data2, headers={'Content-Type':'application/json'})
try:
    resp2 = urllib.request.urlopen(req2)
    print('SCAN STATUS', resp2.getcode())
    print(resp2.read().decode())
except Exception as e:
    print('SCAN ERROR', e)
