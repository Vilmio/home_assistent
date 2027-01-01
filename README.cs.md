# IoTMeter pro Home Assistant

[English](README.md) · **0.9.7** · Home Assistant **2026.12.0** a novější · [Apache 2.0](LICENSE)

Sledujte, kolik elektřiny odebírá váš dům, jakou část využívají jednotlivé spotřebiče a zda se právě nabíjí auto. **IoTMeter** komunikuje přímo se zařízeními Vilmio v místní síti. Začít můžete s jediným přístrojem a další přidat později. Panel a karty na nástěnku jsou součástí balíčku v češtině a angličtině.

![Přehled domu s odběrem ze sítě, tepelným čerpadlem, nabíjecí stanicí a údaji ze všech tří fází](screenshots/overview.png)

Snímky obrazovky ukazují modelová data. [Zobrazit panel na mobilu](screenshots/mobile.png)

## Podporovaná zařízení

| Přístroj | Počet entit | Co můžete sledovat nebo ovládat |
| --- | ---: | --- |
| IoTMeter | 22 | Odběr a dodávku do sítě, výkon, proud, napětí a účiník jednotlivých fází, vstup HDO a stav relé. |
| EVSE HLC | 13 | Stav a důvod nabíjení, příkon a energii, volbu režimu, nastavení ručního proudu a povolení nebo zastavení nabíjení. |
| PVRouter | 16 | Výkon sítě a regulace, ohřev vody, stav baterie střídače, vstup HDO a stav relé. |

IoTMeter a PVRouter poskytují údaje pouze pro čtení. Entity všech zařízení můžete využít ve vlastních nástěnkách a automatizacích. Pro regulaci vám například stačí samotná hodnota proudu na fázi L1.

<!-- ha-marketplace:exclude-start -->

## Instalace

Jako správce Home Assistantu otevřete **Nastavení → Marketplace** a vyhledejte **IoTMeter**. Pokud integraci v katalogu nevidíte, otevřete repozitář pomocí odkazu níže. Přidání repozitáře přes odkaz vyžaduje propojení s GitHubem. Zvolte **Instalovat** a na případnou výzvu restartujte Home Assistant. [Návod pro Marketplace](https://www.home-assistant.io/integrations/marketplace/)

[![Otevřít repozitář IoTMeter v Home Assistant Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Vilmio&repository=home_assistent&category=integration)

### Ruční instalace

Ze zdrojového archivu zkopírujte celou složku [custom_components/vilmio](custom_components/vilmio) do adresáře `custom_components` v konfiguraci Home Assistantu. V kontejneru ověřte, že existuje soubor `/config/custom_components/vilmio/manifest.json`. Restartujte Home Assistant. Balíček už obsahuje komunikační knihovnu i panel.

<!-- ha-marketplace:exclude-end -->

## Připojení prvního zařízení

1. Otevřete **Nastavení → Zařízení a služby → Přidat integraci → IoTMeter** nebo [spusťte průvodce přímo](https://my.home-assistant.io/redirect/config_flow_start/?domain=vilmio).
2. Vyberte nalezený přístroj nebo zadejte jeho místní adresu IPv4. Ručně zadaná adresa má přednost. Před potvrzením zkontrolujte rozpoznaný model a ID.
3. Pro EVSE chráněnou heslem vytvořte klíč v aplikaci stanice v nabídce **Nastavení → Pro technika → Klíč pro jiné systémy**. Vložte ho v Home Assistantu do pole **Klíč**. U stanice bez hesla nechte pole prázdné.
4. U hlavního IoTMeteru vyberte **Celý objekt**. U podružného měřiče zvolte **Tepelné čerpadlo**, **Bojler** nebo **Jiný spotřebič** a přiřaďte ho k hlavnímu měřiči objektu.

V postranní nabídce otevřete **IoTMeter**. Další přístroje připojíte tlačítkem **Přidat zařízení**. V nabídce **Zařízení → Intervaly čtení** nastavíte pro každý přístroj cílový interval 2 až 60 sekund. Výchozí hodnota je 10 sekund. Při pomalé odezvě může další odečet přijít později.

## Historie spotřeby

Klepněte na přístroj v obrázku domu a prohlédněte si průběh výkonu za posledních 12 hodin. Pro historii energie zvolte den, měsíc nebo rok. Na hlavním měřiči uvidíte podíl podružných měřičů, nabíjení auta a ostatní spotřeby domu na odběru ze sítě. Panel vychází z dlouhodobých statistik Home Assistantu. Pokud některé údaje chybějí nebo se měření překrývají, nemusí jít podíly přesně určit.

![Historie energie s rozdělením na ostatní spotřebu domu, čerpadlo a nabíjení auta](screenshots/history.png)

V energetickém panelu Home Assistantu použijte pro každou přípojku jednu sadu celkových čítačů odběru a dodávky v kWh. Tepelné čerpadlo přidejte jako samostatný spotřebič. Jeho spotřeba už je zahrnutá v hlavním měřiči.

## Ovládání nabíjení

Klepnutím na stavovou bublinu stanice zobrazíte režim nabíjení, proud a až 20 dokončených nabíjení uložených ve stanici. Pokud máte přidanou pouze EVSE, otevře se rovnou detail stanice. Na nástěnku lze přidat také samostatnou kartu EVSE.

![Detail EVSE se stavem nabíjení, volbou režimu a údaji o energii](screenshots/evse.png)

- **Ruční režim** nehlídá hlavní jistič domu. Panel si změny nechá potvrdit. Proud nastavujte po celých ampérech od 6 A do limitu potvrzeného stanicí. Vyhněte se častému přepisování režimu a proudu v paměti stanice.
- Bez elektroměru MID uvidíte odhad maximálního příkonu a celková energie nebude dostupná. Stav baterie auta vyžaduje podporovaný přenos dat přes ISO 15118-20.
- PVRouter zobrazí stav baterie jen při připojeném střídači. Stav relé může chybět do prvního přepnutí výstupu. Tato integrace nepodporuje SmartModule.

## Síť a aktualizace

- **Připojení.** Přístroje používají místní HTTP bez šifrování na portu TCP 8000. Používejte důvěryhodnou síť a port nezpřístupňujte z internetu. Klíče neuvádějte ve snímcích obrazovky, protokolech ani hlášeních chyb.
- **Vyhledávání.** Povolte místní všesměrové dotazy na portech UDP 48800 a 48801. Vyhledávání může omezit síť kontejneru, VLAN nebo izolace klientů. U PVRouteru nebo EVSE bez odezvy na vyhledávání zadejte adresu IPv4 ručně.
- **Změna adresy.** U existující položky použijte **Znovu nakonfigurovat**. Pro zachování původního klíče EVSE nechte pole prázdné. Home Assistant před použitím uloženého klíče ověří identitu přístroje. Adresu můžete rezervovat v routeru.
- **Aktualizace z Vilmio.** Doména zůstává `vilmio` a panel je dál dostupný na `/vilmio-iotmeter`. Přidané položky ponechte. Při ruční aktualizaci zálohujte starou složku mimo `custom_components`, nahraďte ji novou, restartujte Home Assistant a obnovte stránku prohlížeče. Zachovejte obsah `.storage`.
- **Starší instalace.** Původní integrace `iotmeter` a `evse_hlc` používají jiné domény. Před přechodem si poznamenejte ID entit, zálohujte Home Assistant a vypněte duplicitní položky. Zkontrolujte automatizace a historii. Údaje z těchto starších integrací se automaticky nepřevádějí.

## Podpora a vývoj

Testy verze 0.9.6 na fyzických zařízeních zahrnovaly dva IoTMetery a EVSE HLC. PVRouter a povely pro nabíjení prošly zkouškami na simulátorech. Podrobnosti najdete v [návodu k panelu](docs/iotmeter-panel.md), [návodu k EVSE](docs/evse-panel.md) a [popisu testů](docs/testing.md). Při [hlášení chyby](https://github.com/Vilmio/home_assistent/issues) uveďte verzi Home Assistantu, verzi integrace, model zařízení a verzi firmwaru.
