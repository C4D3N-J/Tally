// The icon library for categories and accounts: emoji grouped into sections, each with search words.
// One line per icon: the emoji, then the words it should be found by (names, synonyms, common budget uses).
// Icons with no emoji are drawn in src/fonts/tally-icons.ttf (tools/icon-font.py), each on a private-use character
export const PRINTER_3D = "\uE000";

const RAW = {
  "Money": `
💰 money bag income salary wages pay cash savings
💵 cash dollar notes money bills
💴 yen cash money notes
💶 euro cash money notes
💷 pound cash money notes
🪙 coin coins change money crypto
💳 card credit debit card payment
💸 money flying spend expense loss
🏦 bank account savings building
🧾 receipt bill invoice tax
📈 chart up invest investment shares stocks growth
📉 chart down loss shares stocks
💹 chart yen market shares stocks
🤑 money face rich win
💎 gem diamond jewellery luxury precious
🏧 atm cash machine withdrawal
🐷 piggy bank savings save
👛 purse wallet
👜 handbag bag
💼 briefcase work job business salary
📊 bar chart budget stats report
🧮 abacus accounting tax calculate
⚖️ scales law legal lawyer justice
🏛️ government tax council rates
🪪 id card licence identity rego
🎟️ ticket admission event
🎫 ticket pass
🏷️ label tag price sale
↩️ refund return back
🔁 repeat recurring subscription
♻️ recycle refund reuse
🤝 handshake deal loan lend borrow
🎰 slot machine gambling pokies
🎲 dice game gambling board games
🃏 card cards poker gambling
🪃 boomerang refund return
`,
  "Food & drink": `
🛒 groceries supermarket shopping cart trolley food
🍜 noodles eating out ramen asian takeaway
🍔 burger fast food takeaway
🍟 fries chips fast food
🍕 pizza takeaway
🌭 hot dog
🥪 sandwich lunch
🌮 taco mexican
🌯 burrito wrap
🥙 kebab wrap
🍣 sushi japanese
🍱 bento lunch japanese
🍛 curry indian
🍝 pasta spaghetti italian
🍲 stew soup pot
🥗 salad healthy
🥘 paella pan dinner
🍳 cooking breakfast egg pan
🥞 pancakes breakfast brunch
🧇 waffle breakfast
🥐 croissant bakery pastry
🥖 bread baguette bakery
🍞 bread loaf bakery
🧁 cupcake cake bakery
🎂 birthday cake
🍰 cake dessert
🍩 donut doughnut
🍪 cookie biscuit snack
🍫 chocolate snack lollies
🍬 lollies candy sweets
🍦 ice cream dessert
🍿 popcorn movies snack
🥨 pretzel snack
🥜 peanuts nuts snack
🍎 apple fruit
🍌 banana fruit
🍇 grapes fruit
🍓 strawberry fruit
🍉 watermelon fruit
🍊 orange fruit
🥑 avocado
🥕 carrot vegetables veg
🥦 broccoli vegetables veg
🌽 corn vegetables
🍅 tomato vegetables
🥔 potato vegetables
🧀 cheese dairy
🥚 egg eggs
🥛 milk dairy
🍗 chicken meat poultry
🥩 meat steak butcher
🥓 bacon meat
🐟 fish seafood
🦐 prawn shrimp seafood
☕ coffee cafe latte
🍵 tea cafe
🧋 bubble tea boba
🥤 soft drink soda cup
🧃 juice box drink
🍺 beer pub bar alcohol drinks
🍻 beers pub cheers drinks
🍷 wine alcohol drinks
🥂 champagne celebrate drinks
🍸 cocktail bar drinks
🥃 whisky spirits alcohol
🍾 bottle champagne party
🧉 mate drink
🍽️ restaurant dining dinner plate
🥡 takeaway takeout chinese
🍴 cutlery dining food
🧂 salt pantry
🫖 teapot tea
`,
  "Shopping": `
🛍️ shopping bags retail
👕 clothes t-shirt clothing
👖 jeans pants clothing
👗 dress clothing
👔 shirt tie work clothes
🧥 coat jacket clothing
🧦 socks clothing
👟 shoes sneakers runners
👠 heels shoes
🥾 boots hiking shoes
👒 hat
🧢 cap hat
🕶️ sunglasses
💍 ring jewellery wedding engagement
⌚ watch
👓 glasses optometrist
💄 makeup lipstick beauty cosmetics
💅 nails manicure beauty
💇 haircut hairdresser barber salon
💈 barber haircut
🧴 lotion skincare toiletries
🧼 soap toiletries cleaning
🪒 razor shaving toiletries
🎀 ribbon gift
🎁 gift present gifts birthday christmas
🧸 teddy toy toys kids
🪆 doll toy
🛒 cart shopping online
📦 parcel package delivery online shopping
🏬 department store mall
🏪 convenience store shop
🧵 sewing thread craft
🧶 yarn knitting craft
🪡 needle sewing
👜 handbag accessories
🎒 backpack school bag
💐 flowers bouquet florist
`,
  "Home": `
🏠 home house rent mortgage
🏡 house garden home
🏘️ houses property
🏢 apartment building strata body corporate
🔑 key rent lease bond
🗝️ old key
🛋️ couch furniture lounge
🛏️ bed bedroom furniture
🪑 chair furniture
🚪 door
🪟 window
🛁 bath bathroom
🚿 shower water
🚽 toilet plumbing
🧹 broom cleaning cleaner
🧺 laundry basket washing
🧽 sponge cleaning
🪣 bucket cleaning
🧯 fire extinguisher safety
🔧 wrench repairs maintenance tools
🔨 hammer repairs diy tools
🪛 screwdriver diy tools
🪚 saw diy tools
🧰 toolbox tools trade
🪜 ladder diy
🧱 bricks building renovation
🏗️ construction renovation building
🪴 pot plant plants
🌱 seedling garden plants
🌻 sunflower garden
🌳 tree garden yard
🏊 pool swimming
🔥 fire heating gas
❄️ cooling air conditioning snow
🪵 firewood wood
🕯️ candle
🖼️ picture art decor frame
🧊 ice freezer
🗑️ bin rubbish waste
📬 mailbox post mail
`,
  "Transport & travel": `
🚗 car transport driving
🚙 suv car 4wd
🏎️ race car fast
🚕 taxi cab uber rideshare
🚌 bus public transport
🚎 trolleybus tram
🚊 tram light rail
🚆 train public transport commute
🚇 metro subway underground
🚉 station train
🚲 bicycle bike cycling
🛴 scooter kick
🛵 motor scooter moped
🏍️ motorbike motorcycle
🚚 truck delivery moving removalist
🛻 ute pickup truck
🚐 van camper
⛽ fuel petrol gas station
🔋 battery charging ev electric car
🅿️ parking car park
🛣️ motorway tolls road
🚦 traffic lights
🚧 roadworks
🧳 luggage suitcase travel holiday
✈️ plane flights travel holiday airport
🛫 departure flight travel
🛬 arrival flight travel
🚢 ship cruise ferry boat
⛴️ ferry boat
🛥️ boat motorboat
⛵ sailing boat yacht
🚀 rocket launch side hustle growth
🏨 hotel accommodation stay
🏕️ camping tent holiday
🗺️ map travel trip
🧭 compass travel adventure
🏖️ beach holiday vacation
🏝️ island holiday tropical
⛰️ mountain hiking holiday
🏔️ snow mountain ski
🗼 tower sightseeing
🎢 roller coaster theme park
🛂 passport control visa
🌍 globe world travel overseas
🚁 helicopter
🚑 ambulance emergency
🚓 police fines
🚒 fire engine
`,
  "Health & fitness": `
💊 health pills medicine pharmacy chemist
💉 vaccine injection doctor
🩺 stethoscope doctor gp medical
🏥 hospital medical
🦷 tooth dentist dental
👁️ eye optometrist
🩹 bandage first aid
🧠 brain mental health psychology therapy
❤️ heart health love
🫀 heart cardiology
🩸 blood test pathology
🧬 dna genetics
🌡️ thermometer sick
😷 mask sick
🧘 yoga meditation wellness
🏋️ gym weights fitness workout
🤸 gymnastics fitness
🏃 running run fitness
🚴 cycling fitness
🏊 swimming fitness
🥊 boxing martial arts
⚽ soccer football sport
🏀 basketball sport
🏈 football sport
🎾 tennis sport
🏐 volleyball sport
🏏 cricket sport
🏉 rugby footy sport
⛳ golf sport
🎳 bowling
🏓 table tennis ping pong
🏸 badminton
⛸️ ice skating
🎿 ski skiing snow
🏄 surfing surf
🧗 climbing bouldering
🥾 hiking boots
💆 massage spa wellness
🛀 bath relax spa
😴 sleep rest
🍏 green apple healthy diet
🥤 protein shake
`,
  "Fun & hobbies": `
🎉 fun party celebration
🎊 confetti party
🥳 party celebrate
🎬 movies cinema film
🎥 film camera video
🍿 cinema movies popcorn
📺 tv television subscriptions streaming
🎮 games gaming video games console
🕹️ arcade games
👾 gaming
🎧 headphones music spotify
🎵 music song
🎶 music notes
🎤 karaoke singing
🎸 guitar music instrument
🎹 piano keyboard music
🥁 drums music
🎷 saxophone music
🎻 violin music
🎨 art painting creative
🖌️ paint brush art
✏️ pencil drawing
📷 camera photography photos
📸 camera flash photos
🎭 theatre arts show
🎪 circus show
🎡 ferris wheel fair
🎯 target darts goals
🧩 puzzle jigsaw
♟️ chess board games
🪁 kite
🎣 fishing
🏹 archery
🛹 skateboard
🎟️ concert ticket event
🎫 event pass ticket
📚 books reading library
📖 book reading
📰 newspaper news subscription
🎙️ podcast microphone
🧶 knitting craft hobby
🪴 gardening hobby
🍷 wine tasting
🏟️ stadium sport game
🎠 carousel kids fun
🪩 disco ball nightclub dancing
💃 dancing dance
🎲 board games
`,
  "Family & pets": `
👶 baby childcare kids
🧒 child kids
👧 girl kid daughter
👦 boy kid son
👨‍👩‍👧 family
👪 family
🍼 baby bottle formula
🧷 safety pin nappies
🎈 balloon party kids
🏫 school fees education
🧑‍🍼 parenting childcare
💝 gift love
💌 love letter
💑 couple date night
💒 wedding chapel
🎓 graduation university uni
🐶 dog pet vet
🐱 cat pet vet
🐾 paw pets vet
🐰 rabbit bunny pet
🐹 hamster pet
🐠 fish aquarium pet
🐦 bird pet
🐴 horse riding
🐢 turtle pet
🦴 bone dog treats
🦮 guide dog walking
🐕 dog walk
🐈 cat
👵 grandma family elderly
👴 grandpa family elderly
🙏 donation charity thanks
❤️‍🩹 charity care
🎗️ ribbon charity cause
🕊️ dove peace church
⛪ church donation
🕌 mosque
🛕 temple
🕍 synagogue
`,
  "Work & study": `
💼 work job business
👩‍💻 laptop work freelance
💻 laptop computer tech
🖥️ desktop computer
⌨️ keyboard
🖱️ mouse
🖨️ printer printing
${PRINTER_3D} 3d printer 3d printing filament resin maker prints model
📱 phone mobile bill
☎️ landline phone
📞 phone call
📠 fax
📧 email
✉️ letter envelope post
📮 postbox post
📦 shipping postage
📝 notes memo
📒 notebook stationery
📓 notebook
📎 paperclip office supplies
✂️ scissors
📐 ruler school
🖊️ pen stationery
📌 pin
🗂️ files office
🗄️ filing cabinet office
📁 folder
📋 clipboard
📅 calendar
🗓️ planner calendar
⏰ alarm clock
⏳ hourglass time
🏢 office building
🏭 factory
🧑‍🏫 teacher tutoring
🧑‍🎓 student uni
🎓 education tuition uni university
📚 study textbooks
🔬 microscope science lab
🧪 test tube science
🔭 telescope
💡 idea light power electricity
🛠️ tools trade work
👷 construction worker trade
🧑‍🔧 mechanic trade
🧑‍🍳 chef cooking
🧑‍⚕️ health worker nurse
🧑‍🌾 farmer farm
💹 business finance
🏆 trophy award prize bonus
🥇 gold medal first win
🎖️ medal award
📣 marketing ads megaphone
📢 announcement ads
`,
  "Bills & tech": `
💡 electricity power bill lights
🔌 plug power electricity
⚡ energy electricity power
🔥 gas bill heating
💧 water bill
🚰 tap water
🌐 internet wifi nbn broadband
📶 signal mobile data
📡 satellite dish tv
📱 phone bill mobile
☁️ cloud storage icloud
🔒 lock security insurance
🛡️ shield insurance protection
☂️ umbrella insurance
🧯 safety insurance
🚨 alarm security
📺 streaming netflix tv
🎵 music streaming
🎮 game pass subscription
🗞️ news subscription
🖥️ software computer
⌚ smartwatch
🎧 audio headphones
🔋 battery
💾 save disk
💿 cd disc
📀 dvd disc
🔑 password key
🧾 bill invoice
📃 contract document
📄 document page
🏧 bank fees
🏦 loan mortgage
🚗 car loan rego insurance
🧑‍💼 accountant adviser
⚖️ legal fees
🏛️ council rates tax
`,
  "Nature & weather": `
🌱 growth plant green
🌿 herb plant
🍀 clover lucky luck
🌸 blossom flower
🌹 rose flower
🌷 tulip flower
🌼 flower
🍁 maple leaf autumn
🍂 leaves autumn
🌲 pine tree christmas
🌴 palm tree tropical
🌵 cactus desert
🌊 wave ocean surf beach
🌞 sun summer
☀️ sunny weather
🌙 moon night
⭐ star favourite
🌟 glowing star
✨ sparkles other misc magic
🌈 rainbow
☔ rain umbrella
⛄ snowman winter
🌋 volcano
🐝 bee
🦋 butterfly
🐞 ladybird
🐚 shell beach
🪨 rock
🌎 earth world
`,
  "Symbols": `
✨ other misc sparkle
⭐ star
❤️ love heart
🧡 orange heart
💛 yellow heart
💚 green heart
💙 blue heart
💜 purple heart
🖤 black heart
🤍 white heart
💯 hundred perfect
✅ done check tick
❌ cross no
⚠️ warning
❓ question unknown
❗ important
🔔 bell reminder notification
🔕 mute
🏁 finish goal
🚩 flag
🎯 goal target
📍 location place
🔖 bookmark
🗃️ archive
🔀 transfer shuffle
🔄 transfer sync
➕ add plus
➖ minus
💲 dollar sign
💱 currency exchange
🆕 new
🆓 free
🆗 ok
🔝 top
🔟 ten
🅰️ a
🅱️ b
🔵 blue circle
🟢 green circle
🟡 yellow circle
🟠 orange circle
🔴 red circle
🟣 purple circle
⚪ white circle
⚫ black circle
🟦 blue square
🟩 green square
🟥 red square
`,
};

/** [{ name, items: [{ e, k }] }] in display order. Icons repeated in several sections are only listed once. */
export const EMOJI_SECTIONS = (() => {
  const seen = new Set();
  return Object.entries(RAW).map(([name, text]) => ({
    name,
    items: text.trim().split("\n").map((line) => {
      const i = line.indexOf(" ");
      return { e: line.slice(0, i), k: (line.slice(i + 1) + " " + name).toLowerCase() };
    }).filter((x) => x.e && !seen.has(x.e) && seen.add(x.e)),
  }));
})();

/** Icons whose words match every word typed (prefix match, so "gro" finds groceries). */
export function searchEmoji(q) {
  const words = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const all = EMOJI_SECTIONS.flatMap((s) => s.items);
  if (!words.length) return all;
  return all.filter((x) => words.every((w) => x.k.split(/[\s&]+/).some((t) => t.startsWith(w)) || x.e === w));
}
