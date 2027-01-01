# Nabíjecí stanice EVSE HLC

V integraci IoTMeter 0.9.7 otevřete [společný panel IoTMeter](iotmeter-panel.md) na cestě `/vilmio-iotmeter`. Původní samostatná položka menu `/vilmio-evse` se už neregistruje. Při aktualizaci zůstávají zachované entity, historie i nastavení stanice.

V záhlaví panelu IoTMeter a samostatné karty EVSE lze zvolit **Automaticky**, **Světlý** nebo **Tmavý** vzhled. Nastavení si pamatuje každý prohlížeč pro každý účet zvlášť.

## Detail EVSE

Pokud máte jen jednu stanici bez IoTMeteru a PVRouteru, v záhlaví uvidíte **EVSE**. Panel zobrazí stojan se stavovou bublinou a při připojení auta také energii aktuální relace, pokud ji stanice poskytuje. Pod obrázkem následuje přímo ovládání a historie.

V přehledu domu klepněte na bublinu se stavem stanice, na stanici nebo na záložku **EVSE**. Bublina je dostupná i v domě s PVRouterem.

- Při více měřičích vyberte ten, ke kterému stanice patří. Chybějící přiřazení nastavíte přes **Zařízení**. Při více stanicích u jednoho měřiče zvolte konkrétní EVSE v seznamu na záložce.
- Při připojení vozu se u stanice objeví auto s kabelem. Po odpojení auto zmizí. Při ztrátě spojení je stanice ztlumená a ovládání se zablokuje.
- Kruh ukazuje procenta baterie, pokud je vůz poskytuje. Jinak může zobrazit dobu nabíjení. Když chybějí oba údaje, kruh se skryje.
- V detailu najdete dobu nabíjení, energii relace, povolený proud a celkovou energii. Bez měření MID se zobrazuje horní limit výkonu a odhad energie relace. Graf pod detailem čte historii příkonu stanice za posledních 12 hodin.
- Pro vypnutí ovládání na vlastní kartě IoTMeter nastavte v YAML `read_only: true`.

Pod tlačítky jsou stále viditelné vysvětlivky všech čtyř režimů. Pro jejich přečtení nemusíte měnit režim stanice.

| Režim | Jak stanice nabíjí |
| --- | --- |
| ECO | Využije přebytky z fotovoltaiky nebo nízký tarif. Pokud nabíjení řídí IoTMeter, řídí se jeho pravidly. |
| FAST | Nabíjí nejvyšším povoleným proudem a může odebírat energii i ze sítě. |
| Ručně | Proud volíte sami. Stanice v tomto režimu nehlídá hlavní jistič domu. |
| Plán | Stanice plánuje podle času odjezdu a požadované energie v kWh. |

## Historie ve společném panelu

- **Historie nabíjení** ukazuje energii za den, měsíc a rok z hodinových statistik HA pro **Energie celkem**. Když pro období není žádná hodnota z celkového čítače a existují statistiky energie relací, panel je zobrazí jako odhad. Oba zdroje nikdy nesčítá.
- **Dokončená nabíjení na stanici** načte až po rozbalení posledních 20 dostupných záznamů z EVSE. Zobrazuje začátek v časovém pásmu HA, délku relace včetně přestávek, energii a rozlišení MID nebo odhadu. U záznamu bez synchronizovaného času je místo začátku pomlčka. Starší firmware nemusí historii podporovat.
- Historie stanice je oddělená od statistik HA. Může obsahovat nabíjení před instalací integrace. Záznamy se do statistik zpětně nevkládají. Nepředáváme jména, identifikátory vozidel ani údaje z přístupových karet.

## Samostatná karta EVSE na vlastní nástěnce

Na upravitelné nástěnce zvolte **Upravit → Přidat kartu → EVSE**. Editor nabízí volbu stanice a možnost **Pouze čtení**. Ta skrývá úpravy proudu a vypíná ovládání v této kartě. Přístupová práva k entitám se spravují v HA.

Při jedné stanici lze použít i jednoduchou konfiguraci v YAML.

```yaml
type: custom:vilmio-evse-card
read_only: true
```

U více stanic vyberte přístroj v editoru nebo doplňte `device_id` z adresy detailu zařízení v HA. Modul se načte místně. Není nutné ručně přidávat zdroj JavaScriptu, nastavovat IP adresu ani zadávat klíč do karty.

### Jak číst kruh na samostatné kartě

- Tyrkysová označuje nabíjení, modrá připojené auto, žlutá čekání nebo přerušení, červená poruchu. Stav a důvod uvádí také text.
- Pokud vůz poskytuje stav baterie, kruh ukazuje procenta. Jinak může uprostřed zobrazit dobu nabíjení v hodinách a minutách podle údajů ze stanice. Bez potřebných dat zůstane uvnitř silueta auta.
- **Výkon nejvýš** označuje horní limit bez měření MID. **Dobito asi** znamená odhad energie relace. Povolený proud se může lišit od skutečného odběru.
- Klepnutím na měřené hodnoty otevřete podrobnosti a historii v HA. Ikona v záhlaví vede na detail zařízení.
- EVSE má 13 entit včetně nastavení intervalu. Data obnovuje společný koordinátor. Přidané atributy obsahují pouze roli entity, příznaky měření, dostupný nabíjecí protokol, nabízený proud a dobu nabíjení v minutách. Panel nepřistupuje přímo ke stanici.

## Ovládání

Při aktivním nabíjení nabízí detail EVSE možnost **Zastavit nabíjení**. Když je nabíjení povolené, ale právě neprobíhá, tlačítko **Zakázat nabíjení** zabrání jeho spuštění. Obě volby mění stejný přepínač na stanici.

Změnu režimu, nastavení ručního proudu a povolení nebo zákaz nabíjení je nutné potvrdit. Posunutí jezdce samo hodnotu neukládá. V ručním režimu stanice nehlídá hlavní jistič domu. Když se během potvrzování podstatně změní stav, příkaz se zruší. Při výpadku komunikace a při poruše je ovládání zablokované. Po odpojení vozidla nebo dočasném výpadku otevřete nové potvrzení. Ruční proud nastavujte po celých ampérech od 6 A do maxima potvrzeného stanicí. Bez platného maxima je nastavení nedostupné.

Volba **Plán** aktivuje plán nastavený ve stanici. Změny času odjezdu, limitů baterie a fází zůstávají v aplikaci stanice. Karta používá existující služby HA pro režim, proud a povolení nabíjení.

## Testy bez stanice

V prostředí s Playwright a Chromium spusťte `python tests/check_evdetail.py` pro ovládání ve společném panelu, `python tests/check_unified.py` pro celý přehled a `python tests/check_card.py` pro samostatnou kartu. Testy používají simulovaná data a zachytávají příkazy. Podrobnosti najdete v [testovacím návodu](testing.md).
