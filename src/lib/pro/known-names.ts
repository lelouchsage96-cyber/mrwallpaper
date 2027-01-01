/**
 * Spots well-known characters, brands and famous people in a wallpaper's own
 * words, for a hint beside the early access switch. A plain list and no AI
 * call: it only reads what the captions already say, and it decides nothing.
 */
const NAMES = `
Spider[- ]?Man|Peter Parker|Miles Morales|Batman|Superman|Wonder Woman|Iron[- ]?Man|Captain America|Deadpool|Wolverine|Thanos|Venom|Hulk|Joker|Harley Quinn|Doctor Strange|Doctor Doom|Silver Surfer|Loki|Groot|Avengers|X-Men|Marvel|DC Comics
Naruto|Sasuke|Itachi|Kakashi|Madara|Uchiha|Goku|Vegeta|Dragon Ball|Luffy|Zoro|One Piece|Sukuna|Gojo|Jujutsu Kaisen|Tanjiro|Nezuko|Zenitsu|Inosuke|Demon Slayer|Ichigo|Aizen|Levi Ackerman|Eren Yeager|Attack on Titan|Chainsaw Man|Sung Jin-?woo|Solo Leveling|Death Note|Hunter x Hunter|Killua|Genshin|Arlecchino|Baki|Kaneki|Tokyo Ghoul|Evangelion|Totoro|Ghibli|Anya Forger|Hatsune Miku
Pikachu|Pok[eé]mon|Charizard|Mario|Sonic the Hedgehog|Zelda|Minecraft|Fortnite|Roblox|Valorant|Kratos|God of War|GTA|Grand Theft Auto|Call of Duty|PlayStation|Xbox|Nintendo
Mickey|Minnie|Stitch|Disney|Pixar|Lightning McQueen|Simpsons?|Bart Simpson|SpongeBob|Patrick Star|Squidward|Tom and Jerry|Rick and Morty|Shrek|Hello Kitty|Kuromi|Cinnamoroll|Sanrio|Snoopy|Garfield|Winnie the Pooh|We Bare Bears|Ice Bear|Minions?|Labubu|Barbie|Ghostface|Pennywise
Star Wars|Darth Vader|Yoda|Grogu|Mandalorian|Harry Potter|Hogwarts|Stranger Things|Peaky Blinders|Thomas Shelby|John Wick|Breaking Bad|Squid Game|Godzilla|Transformers|Interstellar
Ronaldo|CR7|Messi|Neymar|Mbapp[eé]|Haaland|Yamal|Real Madrid|Barcelona|Manchester United|Liverpool FC|Arsenal|LeBron|Kobe|Michael Jordan|Stephen Curry|Lakers|Dodgers|Yankees|Mookie Betts|Ohtani|Hamilton|Verstappen|Formula 1|Conor McGregor|Khabib|Mike Tyson|Muhammad Ali|David Goggins
Michael Jackson|Drake|Travis Scott|The Weeknd|Kanye|Eminem|Tupac|2Pac|Juice WRLD|XXXTentacion|Lil Peep|Playboi Carti|Taylor Swift|Ariana Grande|Billie Eilish|Lana Del Rey|BTS|Blackpink|Bob Marley|Marilyn Monroe|Elon Musk|Andrew Tate|Nimsdai
Porsche|Ferrari|Lamborghini|BMW|Mercedes|AMG|Audi|Bugatti|McLaren|Nissan GT-?R|Skyline GT-?R|Toyota Supra|Mustang|Dodge|Tesla|Rolls-?Royce|Ducati|Kawasaki|Yamaha|Harley-?Davidson
Nike|Jordan Brand|Air Jordan|Adidas|Puma|Supreme|BAPE|Bathing Ape|Baby Milo|Off-White|Chrome Hearts|St[uü]ssy|Hellstar|Sp5der|Corteiz|Gucci|Louis Vuitton|Dior|Chanel|Prada|Balenciaga|Versace|Rolex|Goyard|Ed Hardy|Apple logo|Coca-?Cola|Pepsi|Monster Energy|Red Bull|Starbucks|McDonald'?s|LEGO|NASA
`;

const FINDER = new RegExp(`(?<![\\p{L}\\p{N}])(?:${NAMES.trim().replaceAll("\n", "|")})(?![\\p{L}\\p{N}])`, "iu");

/** The first one these words mention, as they write it. */
export function knownName(...words: string[]): string | null {
  // Tags write names as one word: "spider_man".
  return FINDER.exec(words.join(" , ").replaceAll("_", " "))?.[0] ?? null;
}
