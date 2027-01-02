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
    'delivery_truck': ['delivery', 'van', 'shipping'], 'boxes': ['supplies', 'stock', 'warehouse', 'package'],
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
    'airport': ['airport terminal', 'terminal'], 'control_tower': ['air traffic control'], 'baggage_claim': ['baggage carousel', 'luggage carousel'],
    'departure_board': ['departures', 'arrivals', 'flight board', 'departures board'], 'gate_seats': ['gate', 'boarding gate', 'waiting area', 'departure lounge'],
    'neck_pillow': ['travel pillow'], 'passport_control': ['immigration', 'customs', 'border control'], 'luggage_tag': ['bag tag'],
    'plane_window': ['window seat view'],
    'swimming_pool': ['pool', 'swimming', 'swim'], 'volleyball': [], 'surfboard': ['surf', 'surfing'], 'skis': ['ski', 'skiing'],
    'yoga_mat': ['yoga', 'stretching'], 'baseball': ['baseball bat'], 'boxing_gloves': ['boxing'], 'ping_pong': ['table tennis', 'ping-pong'],
    'running_track': ['running', 'race', 'athletics', 'finish line'],
    'solar_panel': ['solar energy', 'solar power', 'renewable energy'], 'wind_turbine': ['wind energy', 'wind power', 'wind farm'],
    'pollution': ['air pollution', 'smoke', 'emissions'], 'green_planet': ['environment', 'planet', 'save the planet', 'the earth', 'earth'],
    'plastic_waste': ['plastic', 'waste', 'litter', 'plastic waste'], 'electric_car': ['electric vehicle', 'charging station'],
    'drone': [], 'vr_headset': ['virtual reality', 'vr'], 'satellite': ['space'],
    'robot_arm': ['automation', 'artificial intelligence', 'ai'], 'cloud_upload': ['upload', 'the cloud', 'cloud storage'],
    'electric_scooter': ['e-scooter'], 'computer_chip': ['chip', 'microchip', 'processor'],
    'carnival_mask': ['carnival', 'masquerade'], 'confetti': ['streamers', 'celebration', 'celebrate'], 'wedding_rings': ['wedding', 'ring', 'rings', 'married', 'get married'],
    'wedding_cake': [], 'graduation': ['graduate', 'graduation cap', 'diploma', 'degree'], 'paper_lantern': ['festival', 'lantern festival'],
    'concert': ['stage', 'gig', 'show', 'live music'], 'disco_ball': ['disco', 'nightclub', 'club', 'party night'], 'dj': ['turntable', 'dj set'],
    'tram': ['streetcar'], 'cable_car': ['gondola'], 'sailboat': ['sailing', 'yacht'],
    'traffic_jam': ['traffic', 'rush hour', 'congestion'], 'motorcycle': ['motorbike rider'], 'helicopter': [],
    'bike_helmet': ['cycling helmet'], 'parking_lot': ['parking', 'car park', 'park the car', 'parking space'], 'seat_belt_buckle': ['buckle up', 'fasten your seat belt'],
    'gavel': ['judge', 'trial', 'sentence'], 'handcuffs': ['arrest', 'arrested'], 'courthouse': ['court', 'courtroom'],
    'security_camera': ['cctv', 'surveillance', 'camera surveillance'], 'police_badge': ['badge of a police officer', 'sheriff'],
    'jail': ['prison', 'cell', 'prisoner'], 'magnifying_glass': ['investigate', 'investigation', 'search', 'clue', 'detective'],
    'fingerprint': ['evidence', 'fingerprints'], 'scales_of_justice': ['justice', 'law', 'lawyer', 'fair', 'legal'],
    'university': ['college', 'campus'], 'hourglass': ['sand timer'], 'stopwatch': ['timer', 'on time'], 'chalkboard': ['blackboard', 'classroom', 'lesson'],
    'couple': ['boyfriend', 'girlfriend', 'partner', 'relationship', 'date', 'dating'], 'friends': ['friend', 'best friend', 'friendship', 'high five'],
    'teenager': ['teen', 'teenagers', 'teenage'], 'boss': ['manager', 'supervisor', 'director'], 'team': ['teamwork', 'colleagues', 'coworkers', 'co-workers', 'staff'],
    'tourist': ['tourists', 'sightseeing', 'traveler', 'traveller'], 'customer': ['customers', 'shopper', 'client'], 'athlete': ['runner', 'jogging'],
    'dancer': ['dance', 'dancing'],
    'chess': ['chess board', 'play chess'], 'fishing_rod': ['fishing', 'go fishing'], 'knitting': ['knit', 'yarn', 'wool'],
    'bowling': ['bowling ball', 'bowling alley'], 'telescope': ['astronomy', 'stars at night', 'stargazing'], 'gardening': ['garden', 'vegetable garden', 'plant flowers'],
    'pottery': ['clay', 'ceramics'], 'roller_skates': ['roller skating', 'skates', 'skating'], 'sketchbook': ['drawing', 'draw', 'sketch', 'colored pencils', 'coloured pencils'],
    'tissue_box': ['tissue', 'tissues', 'runny nose', 'sneeze', 'have a cold'], 'crutches': ['broken leg', 'injury', 'injured'],
    'heartbeat': ['heart', 'heart rate', 'pulse'], 'weighing_scale': ['scale', 'weight', 'scales', 'weigh'], 'face_mask': ['mask on', 'surgical mask'],
    'sleep_moon': ['sleep', 'asleep', 'bedtime'], 'hot_water_bottle': [], 'ice_pack': ['swelling', 'bruise'],
    'vitamins': ['vitamin', 'supplements', 'vitamin c'],
    'safe': ['vault', 'safe deposit'], 'mobile_payment': ['contactless', 'pay by phone', 'card machine', 'card reader', 'tap to pay'],
    'discount': ['sale', 'on sale', 'percent off', 'bargain', 'special offer'], 'gift_card': ['voucher', 'gift voucher'],
    'clothes_rack': ['clothes shop', 'clothing store', 'boutique'], 'fitting_room': ['changing room', 'try on'],
    'jewelry': ['jewellery', 'necklace', 'jewelry box'], 'parcel_delivery': ['parcel', 'home delivery', 'doorstep'],
    'online_shopping': ['shop online', 'e-commerce', 'buy online', 'online store'],
    'crosswalk': ['zebra crossing', 'pedestrian crossing', 'cross the street', 'cross the road'], 'roundabout': ['traffic circle'],
    'street_corner': ['corner', 'on the corner', 'street'], 'fountain': ['town square', 'main square'],
    'city_skyline': ['city', 'downtown', 'city centre', 'city center', 'skyscraper', 'skyscrapers'], 'street_lamp': ['streetlight', 'lamppost'],
    'park_bench': ['bench'], 'signpost': ['directions', 'which way', 'turn left', 'turn right', 'go straight'], 'gps': ['location', 'navigation', 'map app'],
    'hot_air_balloon': ['balloon ride'], 'parachute': ['skydiving', 'parachuting'], 'climbing': ['rock climbing', 'climb', 'carabiner', 'rope'],
    'snorkel': ['snorkeling', 'snorkelling', 'diving', 'scuba diving'], 'kayak': ['kayaking', 'canoe', 'canoeing', 'paddle'], 'safari': ['safari jeep', 'jeep'],
    'astronaut': ['space exploration', 'spaceship', 'astronaut helmet'], 'planet_rings': ['saturn', 'planets', 'solar system', 'universe'],
    'ruins': ['ancient ruins', 'heritage site', 'archaeology', 'ancient'],
    'home_office': ['remote work', 'work from home', 'working from home', 'home office', 'remote'], 'pie_chart': ['statistics', 'percentage', 'survey results'],
    'shield': ['security', 'protection', 'privacy', 'safe online', 'online safety'], 'puzzle_pieces': ['partnership', 'merger', 'fit together', 'cooperation'],
    'gears': ['process', 'system', 'mechanism', 'operations'], 'world_network': ['global', 'worldwide', 'global team', 'international'],
    'shipping_container': ['container', 'supply chain', 'import', 'export', 'freight'], 'forklift': ['logistics', 'forklift truck'],
    'checklist': ['to-do list', 'quality control', 'check list', 'tasks'],
    'forest': ['woods', 'trees'], 'water_drop': ['save water', 'drop of water', 'water drop'], 'seedling': ['grow', 'growth of a plant', 'sustainability', 'sustainable'],
}
for fid, ws in SINONIMOS.items():
    if fid in saida or os.path.exists(os.path.join(RAIZ, 'public/vocab/fig', fid + '.webp')):
        for w in ws: add(fid, w)
lista = [{'id': fid, 'en': sorted(ws)} for fid, ws in sorted(saida.items())]
for destino in ('netlify/functions/lib/vocab-figuras.json', 'public/vocab/figuras.json'):
    json.dump(lista, open(os.path.join(RAIZ, destino), 'w'), ensure_ascii=False, indent=0)
print(len(lista), 'figuras')
