# Recorta as figuras de uma grade NxN gerada no Gemini (fundo liso) e salva cada uma
# em .webp com fundo transparente, lado maior de até 400 px.
# uso: vocab_matte.py grade.png saida_dir N nome1 nome2 ... (nome "-" pula a célula)
#      opções por variável de ambiente: TOL (padrão 30), FRANJA (padrão 2.0), BURACOS=1 (tira buracos da cor do fundo)
import sys, os
import numpy as np
import cv2
from PIL import Image

src, outdir, n = sys.argv[1], sys.argv[2], int(sys.argv[3])
nomes = sys.argv[4:]
os.makedirs(outdir, exist_ok=True)
TOL = float(os.environ.get('TOL', 30))
FRANJA = float(os.environ.get('FRANJA', 2.0))
BURACOS = os.environ.get('BURACOS') == '1'

im = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
H, W = im.shape[:2]
ch, cw = H / n, W / n
rel = []
for q, nome in enumerate(nomes):
    if nome == '-':
        continue
    r, c = divmod(q, n)
    y0, y1, x0, x1 = int(r * ch), int((r + 1) * ch), int(c * cw), int((c + 1) * cw)
    t = im[y0:y1, x0:x1]
    h, w = t.shape[:2]
    # cor do fundo: mediana de um anel de 10 px na borda da célula
    anel = np.concatenate([t[:10].reshape(-1, 3), t[-10:].reshape(-1, 3), t[:, :10].reshape(-1, 3), t[:, -10:].reshape(-1, 3)])
    bg = np.median(anel, axis=0)
    dist = np.sqrt(((t - bg) ** 2).sum(axis=2))
    perto = (dist < TOL).astype(np.uint8)
    # fundo = região "perto da cor do fundo" ligada à borda da célula
    nlab, lab = cv2.connectedComponents(perto, connectivity=4)
    borda = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    fundo = np.isin(lab, list(borda))
    if BURACOS:
        for i in range(1, nlab):
            if i in borda:
                continue
            m = lab == i
            if m.sum() > float(os.environ.get("BURACO_MIN", h * w * 0.002)):
                fundo |= m
    # franja: pixel colado ao fundo e ainda puxado para a cor dele sai
    viz = cv2.dilate(fundo.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
    fundo |= viz & (dist < TOL * FRANJA)
    alfa = (~fundo).astype(np.uint8)
    # tira sujeirinhas: fica o que tiver pelo menos 1% da maior peça
    nl, lb, st, _ = cv2.connectedComponentsWithStats(alfa, connectivity=8)
    if nl > 1:
        maior = st[1:, cv2.CC_STAT_AREA].max()
        keep = np.zeros(nl, bool)
        keep[1:] = st[1:, cv2.CC_STAT_AREA] >= max(float(os.environ.get("PECA_MIN", 40)), maior * float(os.environ.get("PECA", 0.01)))
        if os.environ.get('BORDA', '1') == '1':
            # pedaço do vizinho: encosta na borda da célula ou fica longe do objeto principal
            iprinc = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
            def na_borda(i):
                x, y, ww, hh = st[i, 0], st[i, 1], st[i, 2], st[i, 3]
                return x <= 2 or y <= 2 or x + ww >= w - 2 or y + hh >= h - 2
            for i in range(1, nl):
                if i != iprinc and na_borda(i):
                    keep[i] = False
            grandes = [i for i in range(1, nl) if keep[i] and st[i, cv2.CC_STAT_AREA] >= maior * 0.10] or [iprinc]
            gx0 = min(st[i, 0] for i in grandes); gy0 = min(st[i, 1] for i in grandes)
            gx1 = max(st[i, 0] + st[i, 2] for i in grandes); gy1 = max(st[i, 1] + st[i, 3] for i in grandes)
            folga = 0.12 * min(h, w)
            for i in range(1, nl):
                if i == iprinc or not keep[i]:
                    continue
                x, y, ww, hh = st[i, 0], st[i, 1], st[i, 2], st[i, 3]
                dx = max(gx0 - (x + ww), x - gx1, 0); dy = max(gy0 - (y + hh), y - gy1, 0)
                if max(dx, dy) > folga:
                    keep[i] = False
        alfa = keep[lb].astype(np.uint8)
    # borda levemente suavizada
    a = cv2.GaussianBlur(alfa.astype(np.float32), (3, 3), 0.6)
    a = np.where(alfa > 0, np.maximum(a, 0.85), a * 0.6)
    if os.environ.get('DESPILL') == '1':
        # tira o verde do fundo que vaza na borda da figura (fundo verde)
        borda = cv2.dilate((alfa == 0).astype(np.uint8), np.ones((7, 7), np.uint8)).astype(bool) & (alfa > 0)
        t = t.copy()
        r_, g_, b_ = t[..., 0], t[..., 1], t[..., 2]
        lim = np.maximum(r_, b_)
        sp = borda & (g_ > lim)
        g_[sp] = lim[sp]
    rgba = np.dstack([t, a * 255]).clip(0, 255).astype(np.uint8)
    out = Image.fromarray(rgba, 'RGBA')
    bbox = out.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox()
    if not bbox:
        print(nome, 'vazio'); continue
    out = out.crop(bbox)
    lado = max(out.size)
    if lado > 400:
        f = 400 / lado
        out = out.resize((round(out.width * f), round(out.height * f)), Image.LANCZOS)
    out.save(os.path.join(outdir, nome + '.webp'), 'WEBP', quality=88, method=6)
    rel.append(f'{nome} {out.size[0]}x{out.size[1]} fundo={bg.astype(int).tolist()}')
print('\n'.join(rel))
