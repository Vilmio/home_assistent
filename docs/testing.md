# Ověření a příprava vydání

## Kontrola 0.9.7 před vydáním

Pro kontrolu celého balíčku včetně názvu **IoTMeter**, českých a anglických překladů a licence spusťte `python scripts/package.py --check`. Bez volby `--check` vznikne v adresáři `dist` ZIP pro ruční instalaci a kontrolní součet SHA-256. Postup zveřejnění je v [návodu pro Marketplace](publishing.md).

Úplnou sadu prohlížečových kontrol spustí `python scripts/test_frontend.py chromium` a `python scripts/test_frontend.py webkit`. Zkouška v HA kontroluje kromě komunikace také správu panelu. Při odebrání jednoho ze dvou přístrojů musí zůstat aktivní. Po odebrání posledního se má skrýt a po novém přidání opět fungovat bez druhé registrace statických cest.

## Opakovatelný test

V kořeni repozitáře spusťte kontrolu zdrojového kódu a testy v samostatném kontejneru. Používají vlastní dočasný konfigurační adresář. Není potřeba účet, port hostitele, klíč ani přístup k produkční konfiguraci.

```bash
ruff check custom_components/vilmio tests
ruff format --check custom_components/vilmio tests
docker run --rm --network bridge --log-driver none \
  -v "$PWD:/test:ro" -w /test -e DISABLE_JEMALLOC=true \
  --entrypoint python ghcr.io/home-assistant/home-assistant:2026.12.4 \
  -B tests/run.py --ha
```

Na Debianu může být pro Docker potřeba `sudo`. Na ověřeném RPi 5 s 16KiB stránkami je vypnutý jemalloc. Test potřebuje rozhraní pro inicializaci mDNS v jádře HA, proto používá bridge. Místní hledání UDP je v testu nahrazeno řízenými odpověďmi. Veškeré příkazy směřují do simulátorů na loopbacku uvnitř testovacího kontejneru. Při zkoušce záměny přístroje a neplatného klíče se mají objevit dvě hlášky o chybě měření a autentizace.

Samotné testy knihovny lze spustit příkazem `python tests/run.py` s Pythonem 3.12 nebo novějším, aiohttp a yarl. K sestavení knihovny slouží `uv build`. V balíčku pro vlastní instalaci je [vilmio_local](../custom_components/vilmio/vilmio_local) přibalený přímo pod komponentou, aby nebyla potřeba publikace na PyPI.

## Kontrola společného panelu a karet

V prostředí s Playwright, Chromiem a WebKitem spusťte následující skripty. Ve výchozím nastavení používají ukázková data a zachytávají příkazy bez připojení ke skutečné stanici.

```bash
python tests/check_station.py
python tests/check_station.py --browser webkit
python tests/check_theme.py
python tests/check_theme.py --browser webkit
python tests/check_unified.py
python tests/check_wizard.py
python tests/check_wizard.py --browser webkit
python tests/check_iotmeter_card.py
python tests/check_scroll.py
python tests/check_scroll.py --browser webkit
python tests/check_history.py
python tests/check_intervals.py
python tests/check_intervals.py --browser webkit
python tests/check_energy.py
python tests/check_energy.py --browser webkit
python tests/check_shares.py
python tests/check_shares.py --browser webkit
python tests/check_evdetail.py
python tests/check_card.py
```

| Skript | Oblast kontroly |
| --- | --- |
| `check_station.py` | Stav stanice a příkon pod bojlerem v domě s PVRouterem a dvěma měřiči, přechod do detailů, samostatná EVSE bez záložek, obě témata a jazyky, zachování posunu a výběru |
| `check_theme.py` | Společná lišta a nabídka HA, vzhled podle HA nebo systému, ruční volba, uložení po obnovení, oddělení účtů, kontrast a úzký displej |
| `check_unified.py` | Dva měřiče, automatické přiřazení EVSE, ruční přiřazení PVRouteru, kresba stanice bez loga, přepínání záložek a odpovídajících grafů, výpadek stanice |
| `check_wizard.py` | Hledání, zrušení před potvrzením, duplicitní IP, čtyři účely měření, oprávnění správce, animace při změně příkonu, vlastní název, historie a zachování odběru domu |
| `check_iotmeter_card.py` | Odběr, dodávka, nulový výkon, neznámé hodnoty, výběr měřiče a období, detail entity, editor karty |
| `check_intervals.py` | Změny po jednotlivých zařízeních, validace, zachování hodnot, chyba uložení, samotná EVSE, historie relací a oprávnění |
| `check_shares.py` | Společné hodiny měřičů, přechod na zimní čas, součty, podíly, neúplné záznamy, dotykové ovládání a záměna EVSE čítačů |
| `check_energy.py` | Den, měsíc a rok, časové pásmo domácnosti, změna času, import a export, výpadek statistik, rozlišení nuly od chybějícího údaje |
| `check_history.py` | Historie výkonu, přepočet jednotek, záporné hodnoty, práce s klávesnicí, prázdné a nedostupné záznamy |
| `check_scroll.py` | Zachování posunu a aktivního prvku při aktualizaci hodnot a přepínání Den → Měsíc → Rok → Den včetně pomalé odezvy, návratu z mezipaměti a prázdného období ve WebKitu a Chromiu |
| `check_evdetail.py` | Potvrzení změny režimu a proudu, spuštění a zastavení, odmítnutí příkazu po změně stavu či zařízení, režim pouze pro čtení |
| `check_card.py` | Původní samostatná karta EVSE a její ovládání |

Pro test chování Safari použijte WebKit. Pokud v instalaci Playwright chybí, doplníte ho příkazem `python -m playwright install webkit`.

Skripty `check_unified.py`, `check_iotmeter_card.py` a `check_card.py` přijímají volbu `--screenshots adresář` pro uložení náhledů. Graf v testu společného panelu používá simulovaný průběh. Ověření historie skutečného zařízení vyžaduje záznamy v HA.

### Kontrola oprav ve verzi 0.9.6

1. Spusťte `tests/run.py --ha` v dočasném kontejneru podle postupu nahoře. Simulátor ověřuje výpadek řídicí jednotky těsně před povelem, nepřípustný proud, chybějící limit, stav poruchy, párování a nedostupné čerpadlo při spuštění HA.
2. V Chromiu a WebKitu spusťte `python tests/check_recovery.py` a `python tests/check_recovery.py --browser webkit`. Kontrolují obnovu výkonu, pevné přiřazení čerpadla, synchronizaci oken, jednotky a uložení více intervalů.
3. Ve skriptech `check_card.py` a `check_evdetail.py` ověřte, že původní výzva po opětovném připojení vozu nemůže odeslat povel. Testy `check_history.py` a `check_shares.py` pokrývají změny jednotek, chybějící hodiny a překryv v měsíčním i ročním grafu.

### Kontrola panelu ve verzi 0.9.5

1. V domě se dvěma měřiči, PVRouterem a EVSE otevřete detail stanice přes bublinu a detail PVRouteru přes údaj s kapkou pod bojlerem. V sestavě bez EVSE ověřte, že příkon ohřevu zůstal vpravo.
2. V testovací instanci s jedinou EVSE ověřte zobrazení stojanu, stavu, ovládání a historie bez domu a záložek. Při připojení vozu se má objevit auto, při odpojení zmizet.
3. Na počítači i telefonu přejděte na konec historie spotřeby hlavního měřiče. Přepněte **Den → Měsíc → Rok → Den**. Poloha přepínače se má zachovat i při pomalé odezvě a po návratu k dříve načteným údajům.

### Kontrola po aktualizaci na 0.6.0

1. Obnovte stránku a otevřete **IoTMeter** na cestě `/vilmio-iotmeter`. Ověřte, že existující měřiče z verze 0.5.0 mají vlastní přehledy a že se nezměnily jejich entity a historie.
2. Jako správce otevřete **Přidat zařízení**. Přidané přístroje mají být v části **Už v Home Assistantu**. Ověřte, že ruční zadání adresy přidaného přístroje nevytvoří druhou položku. V účtu bez práv správce ověřte, že se tlačítko průvodce nezobrazuje.
3. Ve zkušební instanci v nabídce **Zařízení** u druhého měřiče zvolte **Upravit měření → Tepelné čerpadlo**. V poli **Patří pod** nastavte první měřič. V náhledu porovnejte výkon domu a příkon spotřebiče s příslušnými entitami. Po **Zkontrolovat → Uložit přiřazení** obnovte stránku a přepněte mezi hlavním měřičem a položkou se šipkou **↳**.
4. Klepněte na ikonu čerpadla a potom na EVSE. Graf každé záložky má číst vlastní entitu. Příkon podružného měřiče se nesmí podruhé přičíst k odběru domu. Ověřte čítače **Dnes**, **Včera** a **Celkem** a porovnejte celkový výkon každého měřiče s výkonem jeho tří fází ve stejném okamžiku.
5. Ověřte, že se změna účelu měřiče zobrazí i v jiném prohlížeči. Ruční vazby EVSE a PVRouteru mají zůstat místní pro daný účet a prohlížeč. Vraťte zkušební měřič do původního stavu. Přepínání měřičů, záložek ani změna přiřazení nesmí vyslat řídicí příkaz do stanice.

## Co prošlo na Raspberry Pi

### Verze 0.9.6

Na dvou IoTMeterech a jedné EVSE bylo po obnovení spojení dostupných 57 entit. Domácí odečty se do veřejných ukázek nepoužívají. Fyzická stanice při této kontrole nedostávala testovací povely.

### Verze 0.8.0

- V oddělené instanci HA prošlo 36 testů knihovny a test konfigurace se simulátory. Původní interval 1 s se při načtení položky zvýšil na 2 s se zachováním názvu a vazby měřiče. Služba HA i formulář odmítly hodnotu 1 s. Ověřený rozsah je 2 až 60 sekund.
- Ve WebKitu a Chromiu prošlo rozdělení odběru podle společných hodin včetně dotykového výběru sloupce, chybějících dat, nul a vyšší spotřeby zařízení než odběru ze sítě. Kontrola zahrnovala přepnutí mezi hodinami, dny a měsíci a místní den s 25 hodinami.

### Verze 0.7.0

- V kontejneru HA 2026.12.4 prošlo 36 testů knihovny a integrační ověření 73 entit se čtyřmi simulátory. Zahrnuje změnu intervalu za běhu, opětovné načtení položky, přiřazení podružného měřiče a kontrolu oprávnění ke čtení relací.
- Při souběžném čtení tří fyzických přístrojů v odděleném HA na stejném Pi byl pro všechny nastaven cíl 1 s. První běh trval 90 s, druhý 60 s. U hlavního měřiče přišlo 81 a 56 platných odečtů, u podružného 75 a 41, u EVSE 34 a 22. Mediány rozestupů činily postupně 1,00 a 1,00 s, 1,02 a 1,29 s, 2,13 a 2,34 s. Jde o výsledek konkrétní sítě, firmwaru a současného čtení z hlavního HA. Čtení EVSE zahrnuje ověření identity před každým chráněným požadavkem. Jednosekundovou periodu nelze zaručit.
- Stanice při testu poskytla 18 dokončených relací s měřením MID. Skutečné přístroje dostávaly pouze požadavky GET. Příkazy nabíječky se testovaly jen na simulátoru.

### Verze 0.6.0

- V odděleném Home Assistantu prošel integrační test se čtyřmi simulátory. Dva IoTMetery po 21 entitách, EVSE s 12 a PVRouter s 15 entitami daly celkem 69 entit. Test ověřil přiřazení měřiče už při přidání, změny přes nastavení položky HA, aktualizaci atributů, obnovení po načtení položky a odmítnutí chybného hlavního měřiče, cyklického přiřazení a příliš dlouhého názvu.
- Ve zkušební instanci HA jsme použili dva fyzické IoTMetery a simulovanou EVSE. Ověřili jsme změnu přiřazení přes volby konfigurační položky HA (`options`) a přepnutí přehledů po novém načtení. Účel podružného měření sloužil ke zkoušce rozhraní. Fyzické měřiče poskytovaly jen odečty.

### Dřívější zkoušky

- Po nasazení 0.5.0 do hlavní instance HA měly oba skutečné IoTMetery všech 21 hodnot. Součty činných výkonů fází odpovídaly celkovému výkonu. EVSE měla 12 entit a zobrazila se u jediného měřiče podle jeho seznamu spárovaných stanic. Vůz neposkytl stav baterie. Na stanici jsme ověřili čtení během nabíjení a při připojeném vozidle bez odběru.
- V testovacím prohlížeči na Macu jsme spustili modul poskytovaný hlavní instancí HA s anonymizovaným snímkem těchto 54 entit a vzorky jejich historie. Ověřili jsme přepnutí mezi měřiči, otevření detailu stanice, správné přiřazení grafů a rozložení na telefonu a počítači. Žádný příkaz neodešel. Prohlížeč při tomto testu využil místní kopii dat bez přihlášení do hlavní instance HA.
- V oddělené instanci HA prošlo přepnutí dvou skutečných měřičů v panelu **IoTMeter**. U každého jsme v prohlížeči ověřili 21 entit, součet výkonů fází a zobrazení všech tří období. V době kontroly oba měřily odběr. Opačný směr, nulový výkon a ztrátu spojení pokrývá test s ukázkovými daty.
- Raspberry Pi 5 s Debianem 13, Home Assistant Container 2026.12.4. V samostatné instanci bylo ověřeno přidání v českém rozhraní i restart. Dva skutečné IoTMetery a tři simulátory po restartu opět poskytly 90 entit. Z reálných zařízení se pouze četlo.
- Vyhledání dvou IoTMeterů a EVSE přes lokální síť při současném zapojení ethernetu i Wi-Fi. Přidané přístroje zmizely z nabídky kandidátů. Klíč se zadával pouze u zabezpečené EVSE.
- 32 jednotkových testů včetně zpracování seznamu spárovaných stanic Wi-Fi. Původní integrační zkouška v HA pokryla 48 entit tří simulátorů, stejné číselné ID u různých výrobků, přiřazení stanice k měřiči, DHCP, mDNS, UDP, ruční přidání, chybné klíče, opětovné ověření, změnu adresy, stanici bez hesla, diagnostiku, české a anglické překlady, odebrání a opětovné načtení.
- U simulované EVSE se ověřily všechny režimy, ruční proud 6 a 11 A, zákaz a povolení nabíjení, výpadek řídicí jednotky a zotavení. U měřidla odmítnutí jiného sériového čísla a obnovení dat.
- Karty zařízení byly zkontrolovány v prohlížeči při rozlišení 1440 × 1080 a při simulované šířce telefonu 375 px.

## Před vydáním

1. U skutečné EVSE bez připojeného vozu porovnat stav, důvod, proud a výkon s aplikací. Bez samostatného souhlasu neměnit nastavení.
2. Až bude obsluha u stanice a změny výslovně schválí, poznamenat původní režim, proud a povolení nabíjení. Podle provozních podmínek začít na 6 A, porovnat údaje s aplikací a ověřit povolení nabíjení s připojeným vozem. Nakonec vrátit původní hodnoty a ověřit je. Zkontrolovat noční provoz a výpadky.
3. Porovnat IoTMeter s místním displejem nebo aplikací při odběru a dodávce. Ověřit změnu denních čítačů. Na fyzickém PVRouteru ověřit DHCP, odečet při aktivní a neaktivní regulaci, HDO, relé a střídač. Prozatím je ověřen pouze simulátor PVRouteru.
4. Zkontrolovat změny od poslední verze a ověřit, že snímky a dokumentace obsahují jen ukázková data. Projekt používá licenci Apache 2.0.
5. Dokončit kontroly [Marketplace a Hassfest](https://contributors.home-assistant.io/marketplace/reference/validation/). Vydání zapsat na GitHubu a podat [žádost o přidání do katalogu](https://contributors.home-assistant.io/marketplace/guides/catalog/).
