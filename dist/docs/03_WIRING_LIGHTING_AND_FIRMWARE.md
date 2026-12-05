# ANT-021 R0.8 — Wiring, Lighting & Firmware Architecture

> [!WARNING]
> **Preliminary Bench Spec Only:** Electrical schematics, wire gauges, DMX dimming profiles, and MicroPython firmware architecture below are bench-prototyping specifications. **No electrical safety compliance (UKCA/CE/BS 7671) or procurement release is claimed from 3D geometry or renders.**

---

## 1. 3-Rail Power Architecture & Star Ground (`TB0`)

*(Integrates lean bench architecture from `evidence/CAPTIVE_CALVING_BENCH.md` with companion industrial safety wiring from `R0.8-Execution-Review-v02/support/`.)*

Motion drive power is strictly separated from logic/LED power and safety-control power, tying to a single **Star Ground busbar (`TB0`)**:

| Rail | PSU (Companion ID / Spec) | Loads | Nominal / Peak Draw | Protection & Switching |
|---|---|---|---|---|
| **Drive Rail (`PS6`: `6V / 10A` Isolated)** | Mean Well `LRS-75-6` / `LRS-100-6` (`6.0 V DC`) | `4× SER0063` / `DS3218` servos (`V6_SW` switched bus; or `12V/3A` if Option C `L12-P` chosen) | `~1.5–2.5 A` avg show duty; `9.2 A` worst-case 4-axis stall transient | Main isolator `QS1` -> dual series **Schneider `LC1D18BD`** contactors (`K1`/`K2`) driven by `SR1` + operating cut `K3` + hardware `U_TRIP` + `100 Ω` bleeder; per-axis `INA219` (`0x40–0x43`, `0.10 Ω / 2 W` shunts) |
| **Logic + LED Rail (`PS5`: `5V / 2A`)** | Mean Well `RS-15-5` (`5.0 V DC`) | `Pico 2` (`0.25 A`), `74AHCT125` + `ADS1115` + `INA219` (`0.10 A`), `Pi Zero 2 W` (`0.55 A`), `4×` NeoPixel fragment LED caps (`0.24 A`), Bay E pocket wash (`0.45 A`) | `~0.9–1.2 A` normal; `~1.6 A` peak | `2.5 A` fuse + `1000 µF` bulk cap at LED feed + `100 nF` decoupling at `74AHCT125` |
| **Safety Contactor Rail (`PS24`: `24V DC`)** | `24 V DC` DIN safety PSU (shared or dedicated SELV) | `Pilz PNOZ s4 750104` (`SR1`) safety relay, `LC1D18BD` contactor coils (`K1`/`K2`/`K3`), optocoupled `D2F-01L` NC end-limits | `< 1.0 A` control coil draw | Hardware E-Stop NC + dual-channel service guard interlock NC loop |
| **Architectural DMX / sACN Rail (`24V DC`)** | `24V 2A` (`West`) + `24V 5A` (`Pockets`) + station coves | `WALL-ISO-1` `Arc LED 24V 16W/m RGBW COB (4000K)` (`110.4 W` total across West/E01/E02/W01) + oak station `2850 K` coves/lamps | `~4.6 A` wall pockets + `~1.5 A` stations | `sACN Universe 11 / Art-Net 10` high-freq (`>= 4 kHz`) constant-voltage PWM dimming |

### Star Grounding (`TB0`), Connectors & Wire Gauges
- **Star Ground (`TB0`):** `PS6`, `PS5`, and `PS24` returns meet at **one single star-ground terminal block (`TB0`)** — never daisy-chain logic sensors (`ADS1115`/`INA219`) onto the `V6_SW` servo return path.
- **Wire Gauges & Torque Balance:**
  - `PS6` to contactor/busbar (`6V/10A`): `16 AWG` (`1.5 mm²`) stranded copper; per-servo `V6_SW` feeds: `20 AWG` (`0.5 mm²`).
  - Sensor & optocoupled `D2F-01L` limit-switch harnesses: `24 AWG` twisted/shielded (`JST-XH` keyed).
  - **Flexible Hinge Service Loops (`GP19` buffered NeoPixel data + `5V`):** `3-core 26 AWG` ultra-flex silicone/PTFE wire routed in a strain-relieved **U-loop coaxial to the `+X` hinge shaft** (`Y=7.036 m, Z=0.892 m`), minimum bend radius `>= 8×` cable OD inside PEEK spiral wrap — zero tension or pinch across travel.
  - **Target Torque Verification (Companion + Bench):** Counterweighted `100 g` assembly (`CoM <= 120 mm`) at `1.60:1` reduction (`-5°` to `101°` = `169.6°` servo span) keeps load at **`~44%`** of rated servo torque (matching our `<= 0.130 kg`, `<= 120 mm` CoM, `1.5:1` reduction calculation at `~32%`, vs `146.9 / 170.9 / 136.6 mm` uncounterweighted solids causing `~87%` overload).

---

## 2. Hardware Safety Interlocks (Software-Independent)

```text
230V AC ─► Isolator QS1 ─► PS24 ─► [E-Stop NC] ─► [Service Guard Dual-Ch Interlock NC] ─► Pilz PNOZ s4 (SR1)
                                                                                                 │
PS6 (6V/10A) ─► [K1 (LC1D18BD)] ─► [K2 (LC1D18BD)] ─► [K3 Op Cut / U_TRIP] ─► V6_SW + 100Ω Bleeder ─► 4× Servos
                                                                 ▲
                                                      U_WD (GP16) + AHCT PWM /OE Gate
```

1. **Tool-Fixed Front Guard:** Tamper-resistant Torx/hex polycarbonate/anodised apron along the `-Y` water edge (`<= 4 mm` max opening per BS EN ISO 13857) prevents public access to moving fragments or pinch edges.
2. **Interlocked Rear Service Guard (`SR1` -> `K1`/`K2`):** Dual-channel positively-driven mechanical safety switch on the service hatch wires into **Pilz PNOZ s4 750104 (`SR1`)**, dropping **dual series Schneider `LC1D18BD` contactors (`K1`/`K2`)** on `V6_SW` (with `100 Ω` bleeder resistor discharging rail capacitance) — **cutting all motor energy independent of `Pico 2` or `Pi Zero 2 W` software**.
3. **250 ms Heartbeat Watchdog (`U_WD`) & Quad `AHCT` `/OE` Gate:**
   - `Pico 2` toggles `GP16` (`40 ms` watchdog edges into `U_WD`) and enables its `250 ms` RP2350 hardware WDT while monitoring a **`50 Hz` (`20 ms`) heartbeat** from `clock_bridge.mjs` on `Pi Zero 2 W`.
   - Missing heartbeat (`> 250 ms`), `U_TRIP` over-current trip, or MCU lockup drops `K3` and pulls the **quad `AHCT` PWM `/OE` gate** high (tri-stating servo PWM immediately). Counterweighted (`CoM <= 120 mm`) damped hinges settle gently to rest or `_HardStop` (zero free-fall).

---

## 3. Raspberry Pi Pico 2 (RP2350) MicroPython Control, Homing & Fault Architecture

*(Target firmware baseline from companion `support/`: **`RPI_PICO2-20260406-v1.28.0.uf2`** MicroPython; `ESP32-S3` remains an alternative bench MCU option in `CAPTIVE_CALVING_BENCH.md`; `Pi Zero 2 W` remains show-clock host & `clock_bridge.mjs` telemetry logger ONLY.)*

### Pin & Bus Allocation (Bay E — 4 Axes)
- **PWM Outputs (via Quad `AHCT` `/OE`-gated buffer):** `machine.PWM` (`50 Hz` / `333 Hz`) driving `E_Frag_01..04`.
- **Watchdog Pulse (`GP16`):** `40 ms` heartbeat toggle into hardware watchdog `U_WD` (backed by `250 ms` RP2350 hardware WDT).
- **Buffered NeoPixel Data (`GP19`):** PIO state machine driving `4×` diffused fragment LED caps (`E_Frag_01..04_LED_Cap`) through `74AHCT125` (`3.3V -> 5.0V`).
- **Isolated RS-485 RX (`GP21`):** Receives `50 Hz` `clock_bridge.mjs` show-clock frames and phase/cue triggers from `Pi Zero 2 W` / master bus.
- **I²C Bus:** `4× INA219` current monitors (`0x40–0x43`, `0.10 Ω / 2 W` shunts) + **`ADS1115`** external 16-bit ADC reading potentiometer / hinge angle feedback (`0x48`).
- **Optocoupled End-Limits:** `D2F-01L` NC home & far-travel limit switches via optocouplers (independent of servo internal pots).

### Startup, Homing & Latching Fault State Machine
1. **`LOCKED UNCOMMISSIONED` (Boot Default):** Pico 2 boots strictly into `LOCKED UNCOMMISSIONED` (`K3` open, `/OE` disabled, `V6_SW` unpowered via `100 Ω` bleeder); verifies `SR1`/`K1`/`K2`, all `D2F-01L` NC limits, `ADS1115`, and `INA219` (`0x40–0x43`) health before accepting commission/arm command.
2. **`HOME_SEQ` (Single-Axis Restricted Speed):** Enables `K3` and `/OE`; homes `E_Frag_01 -> 02 -> 03 -> 04` **one axis at a time** at **`3°/s`** (`<= 15°/s` safety cap) until optocoupled `D2F-01L` NC home switch confirms `0.0°`.
3. **`RUN_CUE`:** Executes smooth S-curve trajectories matching `evidence/articulation_cue_data.json` (`f=3901/4021/4141/4201`) and synchronised diffused RGB LED colour ramps (`rest -> shear -> water`).
4. **`FAULT_LATCH` (Immediate Cutoff on Any Violation):**
   - **Current-sense stall (`U_TRIP` + `INA219`):** `I_axis > 1.4 A` for `> 150 ms`
   - **Angle disagreement (`ADS1115`):** `|θ_cmd - θ_pot| > 6.0°` for `> 200 ms`
   - **Over-travel:** Optocoupled `D2F-01L` far limit tripped
   - **Heartbeat loss (`U_WD` / `clock_bridge.mjs`):** `> 250 ms` without valid `50 Hz` frame
   - **Action:** Drops `K3` + `/OE` immediately, logs faulting axis & telemetry to `Pi Zero 2 W`, and **latches until manual physical/operator reset** after inspection.

---

## 4. Physical Wall, Station & Fragment Lighting / sACN Spec (`WALL-ISO-1`)

| Zone | Physical Fixture Spec (`WALL-ISO-1` + Stations) | Power / Optics | Control Protocol (`sACN / Art-Net`) | Concealment & Optical Target |
|---|---|---|---|---|
| **West Wall Fissure (`1.30 m`)** | **Arc LED 24V 16W/m RGBW COB (4000K)** in `17×8 mm` black Al extrusion + **SLP UK `2/3 mm` Opal Frost** + matte-black cutoff lip | `20.8 W` (`24V 2A` PSU) | **sACN Universe 11 / Art-Net 10**, slots **`1–52`** (`WALL-W-A/B`) | Recessed behind overlapping fractured ice lips (`<= 60°` grazing aim `-X`) -> **`0` direct emitter sightlines** (`1.15–1.70 m`) |
| **Carved Pockets `E01`, `E02`, `W01`** | **Arc LED 24V 16W/m RGBW COB (4000K)** in `17×8 mm` black Al extrusion + SLP UK `2/3 mm` Opal Frost + matte-black cutoff lip | `E01`: `2.00 m` (`32 W`), `E02`: `1.70 m` (`27.2 W`), `W01`: `1.90 m` (`30.4 W`); **Pockets total `89.6 W` (`24V 5A` PSU)** | **sACN Universe 11 / Art-Net 10**, slots **`61–72`** (`WALL-POCKETS`) | Tucked behind organic feathered ice lips (`d = 30%`, aimed `-n`) -> **`0` direct sightlines** |
| **East & West Oak Archive Stations + Island Toe-Kick** | `24V` `2850 K` (`CRI >= 95`) cove linear + `2700 K` micro-spot inside brass conical reading shades + plinth toe-kick | `~15 W` coves, `12 W` reading spots, `~27 W` island toe | `sACN` / `DMX512` architectural dimmer channels | Darkened bronze canopy louvers & deep conical shades prevent direct glare onto visitor eyes |
| **Calving Fragment Caps (`E_Frag_01..04_LED_Cap`)** | `5V` NeoPixel (`SK6812` RGBW) behind **`3 mm` opal diffuser cap + `9 mm` throw + `2 mm` opaque black baffle** | `0.24 A` max @ `5V` (`PS5` rail) | `Pico 2` `GP19` PIO + `74AHCT125` | **`<= 5%` inter-fragment optical cross-bleed** target; uniform glowing edge, zero visible raw LED dots |
