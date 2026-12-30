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
# Outras palavras que a mesma figura mostra (para o app achar a figura
# pela palavra da aula). Só sinônimos que a figura mostra sem dúvida.
SINONIMOS = {
    'airplane': ['plane', 'aeroplane'], 'boarding_pass': ['plane ticket', 'boarding card'],
    'suitcase': ['luggage', 'baggage'], 'map': ['city map', 'road map'], 'passport': ['passport'],
    'wallet': ['purse'], 'sunglasses': ['shades'],
    'credit_card': ['card', 'debit card', 'bank card'], 'coins': ['coin', 'change'], 'banknote': ['money', 'cash', 'note'],
    'snow_globe': ['souvenir'], 'swimsuit': ['swimming trunks', 'swim shorts', 'bathing suit', 'swimwear'],
    'sunscreen': ['sunblock', 'sun cream'], 'towel': ['beach towel'], 'flashlight': ['torch'],
    'first_aid_kit': ['first-aid kit'], 'bandage': ['band-aid', 'plaster'],
    'smartphone': ['phone', 'mobile phone', 'cell phone', 'mobile', 'cellphone'], 'charger': ['phone charger'],
    'laptop': ['laptop computer'], 'headphones': [], 'computer_monitor': ['monitor', 'screen', 'computer'],
    'computer_mouse': ['computer mouse'], 'folder': ['file', 'paper folder'], 'paper_clip': ['paperclip', 'clip'],
    'envelope': ['mail'],
    'desk_phone': ['telephone', 'office phone', 'landline'], 'coffee_mug': ['mug', 'cup', 'cup of coffee'],
    'filing_cabinet': ['file cabinet'], 'trash_can': ['bin', 'rubbish bin', 'garbage can', 'wastebasket', 'trash'],
    'shopping_bag': ['bag of shopping'], 'shopping_cart': ['trolley', 'cart', 'shopping trolley'],
    'receipt': ['till receipt'], 'cash_register': ['till', 'checkout'], 'price_tag': ['price', 'label', 'tag'],
    'gift_box': ['gift', 'present'], 'piggy_bank': ['savings'], 'document': ['paper', 'form', 'report'],
    'atm': ['cash machine', 'cash point', 'cashpoint'], 'globe': ['world'], 'lunchbox': ['lunch box'],
    'glue_stick': ['glue'], 'pencil_sharpener': ['sharpener'], 'trophy': ['prize'], 'medal': ['gold medal'],
    'game_controller': ['video game', 'video games', 'controller', 'joystick', 'gamepad'], 'guitar': ['acoustic guitar'],
    'microphone': ['mic'], 'drum': ['drums'], 'movie_ticket': ['cinema ticket'],
    'goggles': ['swimming goggles'], 'sneakers': ['trainers', 'running shoes', 'tennis shoes'],
    'jump_rope': ['skipping rope'], 'fork_knife': ['cutlery', 'fork', 'knife'], 'glass_of_water': ['glass'],
    'french_fries': ['fries', 'chips'], 'soda_can': ['soda', 'soft drink'], 'chocolate_bar': ['chocolate'],
    'farm_barn': ['farm', 'barn'], 'campfire': ['bonfire'], 'leaf': ['leaves'],
    'vacuum_cleaner': ['vacuum', 'hoover'], 'mop_bucket': ['mop'], 'iron': ['ironing'], 'sponge': ['wash the dishes', 'do the dishes'],
    'laundry_basket': ['laundry', 'do the laundry'], 'trash_bag': ['take out the trash', 'garbage bag', 'rubbish'],
    'balloons': ['balloon'], 'party_hat': ['party'], 'fireworks': ['firework', 'new year'], 'candles': ['candle'],
    'christmas_tree': ['christmas'], 'easter_egg': ['easter'], 'clapperboard': ['film', 'movie'],
    'pills': ['pill', 'tablets', 'painkiller'], 'cough_syrup': ['syrup', 'cough medicine'], 'syringe': ['injection', 'vaccine'],
    'tooth': ['dentist', 'toothache'], 'police_car': ['police'], 'fire_truck': ['fire engine'],
    'ship': ['cruise ship', 'ferry'], 'gas_pump': ['petrol', 'gas', 'fuel'], 'traffic_light': ['traffic lights'],
    'road_sign': ['street sign'], 'car_key': ['car keys'], 'train_station': ['station', 'railway station'],
    'stadium': ['arena'], 'post_office': [], 'gas_station': ['petrol station'], 'shopping_mall': ['mall', 'shopping center', 'shopping centre'],
    'hair_salon': ['hairdresser', 'barber', 'salon'], 'padlock': ['lock', 'password'],
    'smartwatch': ['smart watch'], 'usb_stick': ['usb', 'flash drive', 'pen drive'], 'wifi_router': ['wifi', 'wi-fi', 'router', 'internet'],
    'happy': ['glad', 'cheerful'], 'sad': ['unhappy'], 'angry': ['mad', 'furious', 'annoyed'], 'scared': ['afraid', 'frightened'],
    'tired': ['sleepy', 'exhausted'], 'surprised': ['amazed', 'shocked'], 'excited': ['thrilled'], 'nervous': ['anxious', 'worried'],
    'hand': ['hands'], 'foot': ['feet'], 'eye': ['eyes'], 'ear': ['ears'], 'arm': ['arms'], 'leg': ['legs'], 'mouth': ['lips', 'smile'],
    'reception_desk': ['reception', 'front desk', 'receptionist', 'check-in', 'check in'], 'key_card': ['room key', 'keycard'],
    'service_bell': ['bell'], 'pillow': ['pillows'], 'elevator': ['lift'], 'room_service': [],
    'luggage_cart': ['luggage trolley', 'porter'], 'bunk_bed': ['hostel', 'dormitory', 'dorm'], 'door_sign': ['do not disturb'],
    'giraffe': [], 'zebra': [], 'penguin': [], 'tiger': [], 'kangaroo': [], 'dolphin': [], 'owl': [],
    'turtle': ['sea turtle', 'tortoise'], 'butterfly': [],
    'coat': ['winter coat', 'overcoat'], 'scarf': [], 'gloves': ['glove'], 'boots': ['boot'], 'sweater': ['jumper', 'pullover'],
    'jeans': [], 'tie': ['necktie'], 'belt': [], 'pajamas': ['pyjamas', 'pjs'],
    'bookshelf': ['bookcase', 'shelf', 'shelves'], 'wardrobe': ['closet', 'cupboard'], 'curtains': ['curtain'], 'rug': ['carpet'],
    'toilet': ['restroom', 'loo'], 'sink': ['washbasin'], 'microwave': ['microwave oven'], 'oven': ['cooker'], 'armchair': [],
    'statue': ['monument', 'sculpture'], 'castle': [], 'tour_bus': ['sightseeing bus', 'double-decker'], 'binoculars': [],
    'ticket_office': ['ticket booth', 'box office'], 'ferris_wheel': ['big wheel'], 'roller_coaster': ['amusement park', 'theme park'],
    'tour_guide': ['guide', 'guided tour'], 'lighthouse': [],
    'meeting_table': ['meeting', 'meeting room', 'conference room', 'boardroom'], 'presentation': ['projector', 'slides'],
    'handshake': ['shake hands', 'deal', 'agreement'], 'briefcase': [], 'name_badge': ['badge', 'name tag', 'lanyard'],
    'growth_chart': ['chart', 'graph', 'growth', 'sales figures', 'increase'], 'sticky_notes': ['sticky note', 'post-it'],
    'light_bulb': ['idea', 'lightbulb', 'bulb'], 'target': ['goal', 'aim', 'objective'],
    'megaphone': ['marketing', 'announcement', 'advertising'], 'rocket': ['launch', 'startup', 'start-up'],
    'money_bag': ['profit', 'budget', 'revenue'], 'factory': ['manufacturing', 'production'],
    'delivery_truck': ['delivery', 'van', 'shipping'], 'boxes': ['supplies', 'stock', 'warehouse', 'package', 'parcel'],
    'headset': ['customer service', 'call center', 'call centre'], 'video_call': ['video conference', 'online meeting'],
    'contract': ['signature', 'sign a contract'],
    'compass': [], 'hiking_backpack': ['backpacking', 'rucksack', 'hiking'], 'food_truck': ['street food'],
    'market_stall': ['market', 'street market', 'stall'], 'security_gate': ['airport security', 'security check', 'metal detector'],
    'plane_seat': ['seat', 'seatbelt', 'seat belt', 'aisle seat', 'window seat'], 'sleeping_bag': [],
    'picnic_basket': ['picnic'], 'lantern': ['camping'],
    'dice': ['die'], 'board_game': ['board games'], 'yo_yo': ['yo-yo', 'yoyo'], 'playground_slide': ['slide', 'playground'],
    'swing': ['swings'], 'hamster': [], 'parrot': [], 'goldfish': ['fish bowl', 'fishbowl'],
    'superhero': ['superheroes', 'hero', 'cape', 'mask'],
    'pilot': ['airline pilot'], 'mechanic': [], 'scientist': ['science', 'laboratory', 'lab'], 'painter': ['artist', 'painting', 'paint'],
    'singer': ['sing', 'singing'], 'programmer': ['developer', 'software developer', 'coding'], 'photographer': ['photography'],
    'vet': ['veterinarian'], 'mail_carrier': ['mailman', 'postman'],
    'strawberry': ['strawberries'], 'grapes': ['grape'], 'watermelon': [], 'pineapple': [], 'tomato': ['tomatoes'],
    'potato': ['potatoes'], 'onion': ['onions'], 'lemon': ['lemons'], 'avocado': [],
    'sushi': [], 'taco': ['tacos'], 'donut': ['doughnut', 'donuts'], 'cupcake': ['cupcakes'], 'cereal': ['cereal bowl'],
    'toast': [], 'hot_dog': ['hotdog', 'hot dogs'], 'noodles': ['ramen', 'noodle'], 'orange_juice': ['fruit juice'],
    'newspaper': ['newspapers', 'press'], 'news_tv': ['news', 'tv news', 'television news', 'the news'], 'radio': [],
    'social_media': ['social network', 'social networks', 'likes', 'followers'], 'recording': ['vlog', 'record a video', 'filming'],
    'books': ['literature', 'reading', 'novels'], 'soccer_ball': ['football', 'soccer'], 'bicycle': ['cycling'],
    'recycling_bin': ['recycling', 'recycle'],
    'hammer': [], 'screwdriver': [], 'paint_roller': ['paint the wall', 'decorate', 'decorating'],
    'faucet': ['tap', 'leak', 'leaking', 'plumber', 'dripping'], 'apartment': ['flat', 'apartment building', 'rent', 'for rent'],
    'house_key': ['keys', 'keyring', 'house keys'], 'moving_box': ['move house', 'moving', 'move out', 'move in'],
    'toolbox': ['tools', 'tool kit', 'toolkit'], 'ladder': [],
    'snowflake': ['freezing'], 'lightning': ['thunder', 'thunderstorm', 'lightning bolt'], 'wind': ['windy'],
    'potted_plant': ['plant', 'houseplant', 'pot plant'], 'cactus': ['desert'],
}
for fid, ws in SINONIMOS.items():
    if fid in saida or os.path.exists(os.path.join(RAIZ, 'public/vocab/fig', fid + '.webp')):
        for w in ws: add(fid, w)
lista = [{'id': fid, 'en': sorted(ws)} for fid, ws in sorted(saida.items())]
for destino in ('netlify/functions/lib/vocab-figuras.json', 'public/vocab/figuras.json'):
    json.dump(lista, open(os.path.join(RAIZ, destino), 'w'), ensure_ascii=False, indent=0)
print(len(lista), 'figuras')
