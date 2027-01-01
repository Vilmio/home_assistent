# Společný panel IoTMeter

Ve verzi 0.9.7 najdete v postranním menu **IoTMeter** na cestě `/vilmio-iotmeter`. Přehled funguje i se samotnou nabíjecí stanicí nebo PVRouterem. Po aktualizaci integrace restartujte Home Assistant a obnovte stránku prohlížeče. Už přidané měřiče zůstanou samostatné, dokud jim nepřiřadíte jiný účel.

Vlevo od názvu panelu otevřete tlačítkem ☰ postranní nabídku Home Assistantu. Ve stejné liště najdete výběr měřiče, nastavení vzhledu a správu zařízení. Na telefonu se výběr měřiče přesune pod tlačítka. Samostatná karta na nástěnce vlastní tlačítko ☰ nemá.

V záhlaví panelu IoTMeter i na samostatné kartě EVSE otevřete ikonou půleného kruhu, slunce nebo měsíce nabídku **Vzhled panelu**. Volby **Světlý** a **Tmavý** platí pro obě karty. Výchozí volba **Automaticky** sleduje vzhled Home Assistantu a pokud jej HA neposkytne, použije nastavení systému. Volba se ukládá pro přihlášený účet v tomto prohlížeči. Ostatní části HA si ponechají svůj vzhled.

## Stav nabíjecí stanice

Pokud máte jen jednu EVSE bez měřiče a PVRouteru, panel zobrazí stojan se stavem stanice. Po připojení vozu se objeví auto s kabelem. Pod obrázkem najdete rovnou detail, ovládání a historii bez lišty záložek.

V přehledu domu otevřete detail klepnutím na bublinu se stavem, obrázek stanice nebo záložku **EVSE**. Při nabíjení se rozsvítí blesk a při nenulovém příkonu uvidíte pohyb energie ke stanici a autu. Pokud stanice přestane odpovídat, zobrazí se **Offline** a obrázek auta zmizí.

Bublina stanice zůstává viditelná i s PVRouterem. Pod bojlerem najdete u kapky aktuální příkon ohřevu vody v kW. Klepnutím na tento údaj otevřete detail **PVRouter**. V sestavě bez EVSE zůstává údaj o ohřevu vpravo vedle domu.

## Přidání zařízení

První přístroj přidejte jako správce přes **Nastavení → Zařízení a služby → Přidat integraci → IoTMeter**. Pro další přístroje otevřete v panelu **Přidat zařízení**. U hlavního měřiče bez podružného měření otevře stejný postup i volné **+** v obrázku domu. Tlačítka pro přidávání a úpravy měřičů má k dispozici správce HA na panelu nebo kartě s povolenými úpravami.

1. **Najít.** U nově nalezeného přístroje klepněte na **Vybrat**. Pokud se v seznamu neobjeví, použijte **Hledat znovu** nebo **Zadat IP adresu → Ověřit adresu**. Zadejte místní IPv4 adresu. HA ověří model a identitu. PVRouter na aktivní hledání neodpovídá, proto se hodí zadání adresy. V části **Už v Home Assistantu** můžete u existujícího měřiče vybrat **Upravit**.
2. **Přiřadit.** U IoTMeteru zvolte účel měření podle tabulky níže. U spotřebiče vyberte v poli **Patří pod** hlavní měřič a zkontrolujte náhled domu. Volitelný **Název v panelu** může mít až 40 znaků. U EVSE a PVRouteru můžete ponechat automatickou volbu nebo vybrat konkrétní objekt.
3. **Potvrdit.** Klepněte na **Zkontrolovat** a porovnejte přístroj a přiřazení. Pokud EVSE potřebuje klíč, vložte jej pouze do pole pro klíč stanice v tomto kroku. Pomocí **Zpět** lze volbu upravit. Dokončete tlačítkem **Přidat zařízení** nebo **Uložit přiřazení** a zvolte **Zobrazit přehled**.

## Co měří IoTMeter

| Účel | Zobrazení v panelu |
| --- | --- |
| Celý objekt | Samostatný přehled s hlavním měřičem. Tuto možnost zvolte také pro druhý nezávislý objekt. |
| Tepelné čerpadlo | Podružný měřič v domě s ikonou čerpadla. Při kladném příkonu se ventilátor otáčí, pokud prohlížeč povoluje animace. |
| Bojler | Podružný měřič elektrického ohřevu vody. Měření bojleru funguje i bez PVRouteru. |
| Jiný spotřebič | Podružný měřič s ikonou zástrčky. Vlastní název odliší například dílnu od bazénu. |

**Příklad se dvěma měřiči.** Pokud první měří celý dům a druhý pouze tepelné čerpadlo, ponechte u prvního **Celý objekt**. Otevřete **Zařízení**, u druhého vyberte **Upravit měření**, zvolte **Tepelné čerpadlo** a pod **Patří pod** vyberte první měřič. Po potvrzení uvidíte v domě čerpadlo vedle dalších přiřazených přístrojů. Pokud hlavní měřič ukazuje 2,6 kW a čerpadlo 0,9 kW, celkový odběr zůstává 2,6 kW.

Účel, název v panelu a přiřazení pod hlavní měřič ukládá Home Assistant do nastavení daného IoTMeteru. Platí pro všechny uživatele a prohlížeče. Úprava zachová entity a jejich historii. Správce ji může otevřít také přímo na záložce spotřebiče přes **Upravit měření**.

Podružný měřič může patřit jen pod jiný hlavní měřič. Pokud chcete z hlavního měřiče udělat podružný, nejprve přesuňte jeho spotřebiče pod jiný objekt nebo je nastavte jako samostatné. Pokud hlavní měřič z přehledu zmizí, panel nabídne jeho podružné měřiče samostatně.

## Výběr objektu a spotřebiče

- Přepínač v záhlaví uvádí hlavní měřiče a pod nimi položky označené šipkou **↳**. Výběrem hlavního měřiče otevřete záložku **IoTMeter**. Výběrem spotřebiče přejdete do příslušného domu na jeho detail. Při prvním otevření panel upřednostní objekt s přiřazenou EVSE.
- Klepněte na přístroj v obrázku nebo na záložku pod domem. Vybranou záložku poznáte podle oranžového podtržení. S detailem se přepne také graf výkonu. Při více spotřebičích, stanicích nebo regulátorech ve stejném domě můžete přepínat mezi přístroji stejného typu v seznamu na jejich záložce.
- Při obnovování hodnot zůstává výběr zachován. Mezi záložkami lze přecházet šipkami, klávesami Home a End.

## Přiřazení EVSE a PVRouteru

Pokud máte jeden hlavní měřič, panel k němu automaticky zobrazí přidané stanice a regulátory. Při více objektech se EVSE automaticky přiřadí podle měřiče, který ji jako jediný hlásí mezi spárovanými stanicemi Wi-Fi. Když shoda chybí nebo je nejednoznačná, otevřete **Zařízení**, u názvu stanice vyberte objekt a klepněte na **Uložit**. Stejně postupujte u PVRouteru při více objektech.

- Volba **Automaticky** znovu zapne výchozí výběr. Za názvem volby uvidíte, ke kterému měřiči by se přístroj přiřadil.
- Volba **Nepřiřazeno** skryje přístroj u všech měřičů. Pokud v HA žádný měřič není, panel zobrazuje dostupné stanice a regulátory samostatně.
- Ruční přiřazení EVSE a PVRouteru má přednost a platí jen pro váš účet v aktuálním prohlížeči. V telefonu a počítači ho můžete nastavit různě. Přiřazení mění pouze přehled. Nastavení párování a řízení ve fyzických přístrojích zůstává stejné.

Integrace se přibližně každých pět minut dotáže měřiče na `/evseConfig`. Adresy spárovaných stanic Wi-Fi porovná s již přidanými aktivními EVSE v integraci IoTMeter. Na adresy ze seznamu sama nenavazuje spojení. Pokud starší firmware seznam neposkytuje, běžné odečty dál fungují. Po deseti minutách bez obnovení dříve zjištěného párování přestane panel toto přiřazení používat. Ruční přiřazení se synchronizuje mezi otevřenými kartami daného účtu ve stejném prohlížeči.

## Intervaly čtení

1. Jako správce otevřete **Zařízení → Intervaly čtení**. Pokud máte pouze EVSE, otevře se rovnou nastavení intervalů.
2. U každého zařízení zadejte celé číslo od **2 do 60 sekund** a zvolte **Uložit intervaly**. HA ukládá změny po jednotlivých přístrojích. Při chybě panel vypíše, u kterých zařízení se uložení nepodařilo.
3. Na stránce zařízení v HA odpovídá tomuto nastavení číselná entita **Interval načítání dat**. Pro automatizace vyberte tuto entitu v akci `number.set_value`. Její role je `polling_interval`. U EVSE je **Ruční proud** samostatná entita s jiným účelem.

Výchozí hodnota je 10 sekund. Při aktualizaci se původní interval 1 s automaticky zvýší na 2 s. Ostatní intervaly se zachovají. Změna platí i po restartu. Při vypnutém automatickém načítání položky v HA zůstává čtení vypnuté. Všechny senzory jednoho přístroje sdílejí cyklus čtení. Automatizace a vlastní karty mohou například číst **Proud L1**, **Proud L2** a **Proud L3** nezávisle na tom, zda je panel otevřený.

Interval je cílová hodnota. Požadavky na jeden přístroj se nepřekrývají. Pomalá odezva, nedostupnost zařízení nebo vytížení sítě mohou další odečet zpozdit. Kratší interval může zvýšit objem síťového provozu a velikost databáze Recorderu. Při návrhu regulace počítejte i s nedostupnými nebo zastaralými hodnotami.

## Údaje a historie

| Záložka | Přehled | Graf za posledních 12 hodin |
| --- | --- | --- |
| IoTMeter | Výkon, proud, napětí a účiník L1–L3, odebraná a dodaná energie, HDO a relé | Celkový výkon sítě se znaménkem |
| Spotřebič | Údaje z vybraného podružného měřiče, fáze a čítače energie | Příkon vybraného spotřebiče |
| PVRouter | Příkon a proud bojleru, jeho spotřeba dnes i celkem, výkon pro regulaci, baterie střídače, HDO a relé | Příkon bojleru |
| [EVSE](evse-panel.md) | Stav a důvod nabíjení, údaje o voze a nabíjení, potvrzované ovládání | Příkon stanice, při chybějícím měření MID horní limit |

Šipky a popisek u sloupu ukazují směr výměny se sítí. Při nulovém výkonu se pohyb na přívodu zastaví. Kladné hodnoty po fázích znamenají odběr, záporné dodávku. Délka úsečky ukazuje velikost výkonu ve společném měřítku. Volby **Dnes**, **Včera** a **Celkem** přepínají čítače energie přímo z měřiče. Časový rozsah grafu se tím nemění.

Střešní panely jsou ilustrace. U PVRouteru je můžete skrýt přes **Zařízení → Zobrazit panely na střeše**. Z příkonu bojleru ani z výměny elektřiny se sítí nelze určit výrobu fotovoltaiky.

Graf čte historii právě vybrané entity v Home Assistantu. Čas a výkon zjistíte pohybem ukazatele, dotykem nebo šipkami po minutách. Klávesy Page Up a Page Down posouvají čas po hodinách. Při nedostupnosti dat se čára přeruší. Pokud graf hlásí **Zatím bez záznamů** nebo **Historie není dostupná**, ověřte, že HA ukládá historii dané entity a že k ní máte přístup. Klepnutím na hodnotu v detailu otevřete podrobnosti entity v HA.

## Karta na vlastní nástěnce

V nabídce **Upravit → Přidat kartu → IoTMeter** ponechte **Všechny měřiče s přepínačem** nebo v editoru vyberte jeden měřič. Dvě samostatné karty tak mohou ukazovat různé části domu. Typ karty z verze 0.4.0 zůstává stejný.

Pro přehled s přepínačem, vypnutým ovládáním EVSE a skrytým průvodcem přidávání a úprav měřičů použijte v YAML následující konfiguraci.

```yaml
type: custom:vilmio-iotmeter-card
read_only: true
```

Vybrat konkrétní měřič lze také pomocí `device_id` z registru zařízení HA. Pevně vybraná karta skryje přepínač. Pokud vybraný měřič odeberete, karta zobrazí informaci o nedostupnosti. Volba `read_only` ovlivní ovládání jen na této kartě. Přístupová práva k entitám spravujte v HA.

### Kalendářní historie energie

Pod grafem výkonu vyberte **Den** pro hodinové údaje, **Měsíc** pro jednotlivé dny nebo **Rok** pro měsíce. Při přepínání zůstává graf na stejném místě i během načítání údajů. Šipkami projdete období, klepnutím na datum se vrátíte k aktuálnímu období. U hlavního IoTMeteru můžete přepínat odběr a dodávku. Podružný měřič ukazuje vlastní odběr. Odběr podružného měřiče se k domu znovu nepřičítá.

Graf používá přírůstky celkových čítačů v kWh z dlouhodobých hodinových statistik HA v časovém pásmu domácnosti. Recorder musí pro dané entity ukládat statistiky. Údaj pod grafem popisuje pokrytí období. Chybějící údaje zůstanou prázdné. Součet v grafu může být nižší než živé čítače přímo ze zařízení, zejména po první instalaci, při výpadku záznamu nebo před zpracováním právě probíhající hodiny.

### Podíl na odběru

Na záložce hlavního IoTMeteru zvolte **Historie spotřeby → Odběr** a období **Den**, **Měsíc** nebo **Rok**. Barevné části sloupců ukazují ostatní spotřebu domu, jednotlivé podružné měřiče a přiřazené nabíjecí stanice. Pod grafem jsou hodnoty v kWh a procentech. Klepněte na sloupec nebo přes něj přesuňte ukazatel, abyste viděli vybranou hodinu, den nebo měsíc. Tlačítko **Celé období** obnoví souhrn. Na klávesnici použijte šipky a Escape.

Ostatní spotřeba domu se počítá odečtením měřených spotřebičů a nabíjení od odběru hlavního měřiče. Výpočet používá aktuální přiřazení zařízení i pro starší období. Zahrňte pouze vzájemně nezávislé okruhy. Pokud podružný měřič zahrnuje i přiřazenou EVSE, jejich odběr se překrývá. Při vlastní výrobě nebo vybíjení baterie může být odběr ze sítě nižší než skutečná spotřeba.

- Rozdělení pracuje pouze s hodinami, ve kterých mají všechny zahrnuté přístroje záznam i za předchozí hodinu. První přírůstek po mezeře může patřit více hodinám a do podílů se nezapočítá. Pokud má hlavní měřič delší historii, může se celková energie v grafu lišit od součtu za společné hodiny. Chybějící údaje se nepovažují za nulu.
- Pokud součet dílčích odběrů v některé hodině převýší celkový odběr, panel ukáže upozornění a vynechá zbytek i procenta. Šrafovaný sloupec značí odběr bez úplného rozdělení.
- Má-li EVSE záznamy z elektroměru, používá se změna celkové energie. Bez těchto dat může panel použít statistiky relací s označením odhadu. Energii nezapočítá z obou zdrojů současně.
