"""Gera o icone do app em todos os tamanhos a partir de logo-app-original.png.
Uso, na raiz do projeto: python3 lojas/arte/gerar-icones.py"""
from PIL import Image, ImageDraw
import os, shutil
ARTE = 'lojas/arte/logo-app-original.png'
RES = 'android/app/src/main/res'
TOPO, BASE = (247, 147, 30), (240, 201, 155)   # degrade da arte
PRETO = (0, 0, 0)

arte = Image.open(ARTE).convert('RGB').getchannel('R')
# O fundo da arte tem vermelho ~245 e a estatua, 0: a diferenca vira o recorte.
recorte = arte.point(lambda r: max(0, min(255, round((238 - r) / 238 * 255))))
recorte = recorte.crop(recorte.point(lambda a: 255 if a > 90 else 0).getbbox())

def fundo(w, h=None):
    h = h or w
    g = Image.new('RGB', (1, h))
    for y in range(h):
        t = y / max(1, h - 1)
        g.putpixel((0, y), tuple(round(a + (b - a) * t) for a, b in zip(TOPO, BASE)))
    return g.resize((w, h))

def mascara(lado, ocupa):
    """Estatua centralizada num quadrado; 'ocupa' = largura em relacao ao lado."""
    w = round(lado * ocupa); h = round(w * recorte.height / recorte.width)
    m = Image.new('L', (lado, lado), 0)
    m.paste(recorte.resize((w, h), Image.LANCZOS), ((lado - w) // 2, (lado - h) // 2))
    return m

def icone(lado, ocupa=.78):
    i = fundo(lado); i.paste(PRETO, (0, 0), mascara(lado, ocupa)); return i

def camada(lado, cor, ocupa=.49):
    i = Image.new('RGBA', (lado, lado), cor + (0,)); i.putalpha(mascara(lado, ocupa)); return i

def main():
    icone(1024).save('lojas/imagens/icone-1024-app-store.png')
    icone(512).save('lojas/imagens/icone-512-google-play.png')
    icone(1024).save('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png')
    for nome, n in dict(mdpi=1, hdpi=1.5, xhdpi=2, xxhdpi=3, xxxhdpi=4).items():
        d = f'{RES}/mipmap-{nome}'
        abertura = f'{d}/abertura_marca.png'      # estatua laranja da tela de abertura
        if not os.path.exists(abertura): shutil.copy(f'{d}/ic_launcher_foreground.png', abertura)
        g, l = round(108 * n), round(48 * n)
        camada(g, PRETO).save(f'{d}/ic_launcher_foreground.png')
        camada(g, (255, 255, 255)).save(f'{d}/ic_launcher_monochrome.png')
        icone(l).save(f'{d}/ic_launcher.png')
        r = icone(l, .70).convert('RGBA'); m = Image.new('L', (l * 4, l * 4), 0)
        ImageDraw.Draw(m).ellipse((0, 0, l * 4 - 1, l * 4 - 1), fill=255)
        r.putalpha(m.resize((l, l), Image.LANCZOS)); r.save(f'{d}/ic_launcher_round.png')

if __name__ == '__main__': main()
