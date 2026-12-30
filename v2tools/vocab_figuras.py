# Gera netlify/functions/lib/vocab-figuras.json: o banco de figuras que a
# aula de vocabulário pode usar (Kids, figuras do vocabulário e ícones que
# o piloto usa), cada uma com as palavras em inglês que ela mostra.
# Rodar de novo sempre que entrarem figuras novas em public/vocab/fig.
import json, os
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
saida = {}
def add(fid, palavra):
    p = palavra.strip().lower()
    if not p: return
    saida.setdefault(fid, set()).add(p)
for k in json.load(open(os.path.join(RAIZ, 'public/kids/figuras.json'))):
    add(f"kids:{k['id']}", k['en'])
for arq in sorted(os.listdir(os.path.join(RAIZ, 'public/vocab/fig'))):
    if arq.endswith('.webp'):
        fid = arq[:-5]
        add(fid, fid.replace('_', ' '))
piloto = json.load(open(os.path.join(RAIZ, 'public/vocab/freedom-a1.json')))
for t in piloto['temas']:
    for p in t['palavras']:
        img = p.get('img')
        if img and (img.startswith('kids:') or img.startswith('icone:') or os.path.exists(os.path.join(RAIZ, 'public/vocab/fig', img + '.webp'))):
            add(img, p['en'])
lista = [{'id': fid, 'en': sorted(ws)} for fid, ws in sorted(saida.items())]
for destino in ('netlify/functions/lib/vocab-figuras.json', 'public/vocab/figuras.json'):
    json.dump(lista, open(os.path.join(RAIZ, destino), 'w'), ensure_ascii=False, indent=0)
print(len(lista), 'figuras')
