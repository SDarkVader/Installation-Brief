# ANT-021 R0.8 — Captive Calving Bench Hardware & Safety Specification

> [!WARNING]
> **Engineering & Safety Disclaimer:** This document is a preliminary bench-prototyping engineering specification derived from CAD/Blender geometry (`ANT-021_R0.8_AGY_Review_v01.blend`) and JSON verification data. **No procurement release, electrical compliance (UKCA/CE/BS 7671), or physical public-safety claim is made from a digital render or simulation.** All actuator margins, thermal duty cycles, cyclic hinge fatigue, pinch clearances, and guard-interlock cutoffs must be physically proven on the 1-fragment dummy rig and Bay E bench prototype before exhibition deployment.

---

## 1. Mechanism Concept & Modelled Bay E Geometry

All four moving fragments in **Bay E** (`E_Frag_01` – `E_Frag_04`) operate as a **CAPTIVE** mechanism: every fragment is permanently retained on a dual-bearing `+X` hinge shaft (`Y = 7.036 m`, `Z = 0.892 m`, `32 mm` above the `Z = 0.860 m` level water datum) with a rear counterweight arm (`_CaptiveArm`) and stationary mechanical hard stop (`_HardStop`) inside a guarded enclosure. **There is NO free-fall release and NO exposed visitor-side pinch mechanism.**

Verified geometry from `evidence/articulation_cue_data.json` and `evidence/articulation_verification.json`:

| Fragment | Pivot X (m) | W × H × T (mm) | Rest / Crest / Settle (°) | Hard Stop (°) | Cue Timing @ 30 fps (Rel / Crest / Settle) | Min Inter-Frag Gap |
|---|---:|---|---|---|---|---|
| `E_Frag_01` | 4.4270 | 72 × 215 × 56 | 0.0 / 78.0 / 75.0 | 80.5 | f=3901 / 3945 / 3972 (1.47 s crest) | `9.52 mm` min across 47 poses (`0` collisions) |
| `E_Frag_02` | 4.5085 | 80 × 242 × 62 | 0.0 / 89.0 / 86.0 | 91.5 | f=4021 / 4068 / 4096 (1.57 s crest) | `9.52 mm` min (`0` collisions) |
| `E_Frag_03` | 4.5880 | 68 × 205 × 52 | 0.0 / 94.0 / 91.0 | 96.5 | f=4141 / 4190 / 4216 (1.63 s crest) | `9.52 mm` min (`0` collisions) |
| `E_Frag_04` | 4.6605 | 66 × 178 × 48 | 0.0 / 42.0 / 39.0 | 44.5 | f=4201 / 4238 / 4260 (1.23 s crest) | `9.52 mm` min (`0` collisions) |

---

## 2. Kinematic Load Analysis & Resolving the 171 mm / 87% Overload

### Why Un-Counterweighted Direct Drive Overloads
For the largest fragment (`E_Frag_02`, `242 mm` height), an un-counterweighted solid/heavy scenic shell with top-mounted LED cap places the effective centre of mass (CoM) at **`~171 mm`** above the `+X` hinge axis. At `~89°–94°` crest (near horizontal), static gravitational torque rises directly with `m · g · r_CoM`:
- With an un-balanced assembly (`r_CoM = 171 mm`, ~`0.24–0.28 kg` scenic + yoke mass + seal/accel margin), hinge load torque reaches **`~0.44–0.47 N·m` (`4.5–4.8 kg·cm`)** — **`~87%` of a 6V mid-size digital servo's `0.54 N·m` (`5.5 kg·cm`) continuous rated load** on a 1:1 direct shaft, leaving negligible margin for lip-seal drag, thermal derating, or cyclic acceleration.

### Counterweighted + 1.5:1 Reduced Solution (Target Envelope)
By hollowing the scenic shell (`55–65 g` hollow SLA/PU foam-core + `15 g` diffused silicone/acrylic LED cap) and adding a compact rear brass/steel counterweight on `_CaptiveArm` behind the `Y = 7.036 m` pivot:
- **Total moving mass per channel:** `m <= 0.130 kg` (`130 g`)
- **Balanced effective CoM radius from `+X` hinge:** `r_CoM <= 120 mm` (`0.120 m`; modelled target `<= 115 mm`)
- **Peak static gravitational torque (`θ = 90°`):** `τ_grav = 0.130 × 9.81 × 0.120 = 0.153 N·m` (`1.56 kg·cm`)
- **Dynamic inertia + hinge seal/bearing friction + 1.25× safety margin:** `τ_hinge,peak ≈ 0.22 N·m` (`2.24 kg·cm`)
- **Through a `1.5:1` mechanical reduction** (20T:30T HTD-3M belt or 1.5:1 spur gear / crank linkage, `η ≈ 0.85`):
  - **Peak actuator shaft torque:** `τ_shaft = 0.22 / (1.5 × 0.85) ≈ 0.173 N·m` (`1.76 kg·cm`)
  - **Ratio to 6V rated continuous load (`0.54 N·m` / `5.5 kg·cm` on SER0063):** **`32.0%`** (**strictly `< 50%` of rated torque**, resolving the `171 mm / 87%` overload).

---

## 3. Actuator Options Comparison *(Bench Options — Not Settled Choices)*

| Option | Status | Key Electrical / Mechanical Specs | Peak Load vs Rating | Strengths | Weaknesses / Risks |
|---|---|---|---|---|---|
| **Option A: 9g Metal-Gear Micro Servo** (e.g., MG90S) | **REJECTED** | 4.8–6.0V; stall `~0.18–0.22 N·m` (`1.8–2.2 kg·cm`); continuous `< 0.07 N·m` | **Stall at or below peak hinge load (`0.22 N·m`)** — zero margin | Very cheap (~£3–£5), tiny footprint | Unacceptable stall/gear-strip failure under cyclic duty or seal drag; high backlash; no feedback |
| **Option B: 6V Metal-Gear Digital Servo + 1.5:1 Reduction + Counterweight** (`DFRobot SER0063` or `DS3218`) | **Primary Rotary Option** | **SER0063 @ 6.0V:** Stall `16.5 kg·cm` (`1.62 N·m`), **Rated load `5.5 kg·cm` (`0.54 N·m`)**, `0.185 s/60°`, stall `2.3 A`, IP54.<br>**DS3218 @ 6.0V:** Stall `~18–19 kg·cm` (`1.77–1.86 N·m`), stall `~1.8–2.0 A` | Peak shaft torque `0.173 N·m` (`1.76 kg·cm`) = **`32%` of SER0063 continuous rating** (`< 11%` stall); **`< 50%`** rated limit met | Fast smooth `1.2–1.6 s` calving arcs; quiet; compact inside Bay E under-deck; economical (~£12–£22/axis) | Backdrivable if unpowered (requires counterweight + damped rest stop); needs external shaft sensor for closed-loop trip |
| **Option C: 12V Micro Linear Actuator** (`Actuonix L12-30-100-12-P` / `L12-50-50-12-P` or generic 12V feedback) | **Alternative Linear Option** | 12V DC; **L12-P 100:1 (30 mm stroke):** `42 N` max force, `13 mm/s` no-load, `~246 mA` stall, internal pot feedback, IP54.<br>**50:1 variant:** `22 N`, `25 mm/s` | On a `20 mm` crank arm (`~29 mm` stroke for `94°`), `42 N` yields `0.84 N·m` peak (`~26%` duty at `0.22 N·m`) | **Non-backdrivable leadscrew** holds angle on power loss; built-in analog position pot; very low current (`< 0.3 A`/axis) | Higher unit cost (~£65–£85/axis); 100:1 is ~2.3 s for `94°` (slower than `1.5 s` cue unless 50:1 used); requires 12V PSU + H-bridge/LAC driver |

*Decision gate:* Final actuator selection between **Option B** and **Option C** is deferred until physical torque, acoustic noise, and 10,000-cycle wear testing on the **1-fragment dummy rig**.

---

## 4. Controller Options Comparison *(Bench Options — Not Settled Choices)*

**Core Safety Principle:** A Linux SBC (`Raspberry Pi Zero 2 W`) has non-deterministic scheduling, SD-card I/O stalls, and OS boot/freeze latency; therefore **Pi Zero 2 W is strictly restricted to show-clock host & telemetry logger and must NEVER be the sole owner of hazardous motion, end-limits, or watchdog cutoffs.** Real-time PWM, ADC fault sensing, and hardware watchdog latching belong to a dedicated deterministic MCU.

| Controller | Role | Motion / LED / Sensing Interfaces | Strengths | Limitations / Mitigations |
|---|---|---|---|---|
| **Option M1: Raspberry Pi Pico 2 (RP2350)** | **Real-time Motion & Safety MCU** | 16× hardware PWM slices (`50–333 Hz` servo); PIO state machines for glitch-free RGB LEDs; 3× internal 12-bit ADC + I²C/SPI external 4-ch ADC (`ADS1115`) & current monitors (`INA219`); hardware watchdog | Ultra-deterministic PIO + dual Cortex-M33; zero Wi-Fi/OS jitter; ~£5 unit cost | Only 3–4 internal ADC pins on standard board → add I²C/SPI ADC (`ADS1115` + `INA219`) for 4× current + 4× angle channels |
| **Option M2: ESP32-S3** | **Real-time Motion & Safety MCU** | 8× hardware LEDC PWM; RMT hardware peripheral for RGB LEDs; dual 12-bit SAR ADCs (up to 20 ch); built-in TWAI (CAN) for 8-bay bus; hardware watchdog | Plenty of native ADC channels for 4× current + 4× angle without extra ADC IC; native CAN/RS-485 for multi-bay scaling; ~£7–£9 | Internal ADC non-linearity near rails → calibrate 10–90% range or use `INA219` I²C current shunts; disable Wi-Fi/BLE during show run |
| **Raspberry Pi Zero 2 W** | **Show-Clock Host & Telemetry Logger ONLY** | USB-CDC / UART link (`115200 baud`) to MCU; sends frame clock / caption sync & `100 ms` heartbeat; logs fault events & cycle counts | Easy network/show-control integration, JSON logging, and caption HUD sync | **Never drives servos or safety relays directly.** If Linux hangs or heartbeat stops for `> 250 ms`, MCU drops drive enable |

**Mandatory Interface Glue (for both M1 and M2):**
- **`74AHCT125` Quad Level Shifter:** Translates `3.3 V` MCU GPIO to crisp `5.0 V` CMOS logic for addressable RGB LED data lines (`E_Frag_01..04_LED_Cap`) and buffered servo PWM lines.
- **Per-Channel Current & Angle Sensing:** `4× INA219` (or `ACS712` / low-side shunt + op-amp) on the `6V` servo feeds + `4×` independent hinge-shaft angle sensors (`AS5600` magnetic encoder or `Bourns 3382G` conductive-plastic pot) read by the MCU for closed-loop fault detection.

---

## 5. Power Budget & Isolated Dual-Rail Architecture

All motion power is **galvanically/topology-separated from the logic & LED supply** at the distribution panel (common star reference only at PSU ground bus, with hardware safety cutoff strictly interrupting the `6V` drive rail):

| Rail | Supply Rating | Connected Loads (Bay E — 4 Fragments) | Normal Show Load | Peak / Fault Envelope | Margin |
|---|---|---|---|---|---|
| **Drive Rail (`6V / 10A` Isolated)** | `6.0 V DC, 10 A` (`60 W`, e.g. Mean Well `LRS-75-6` / `LRS-100-6`) | `4× SER0063` / `DS3218` servos via hardware interlock relay + per-channel polyfuse/current shunt | `~1.5–2.5 A` (`9–15 W`) with 1–2 fragments moving staggered per `articulation_cue_data.json` | `9.2 A` if all 4 axes hit `2.3 A` stall simultaneously (caught in `< 150 ms` by current trip) | **> 3× normal; covers 4× stall transient** |
| **Logic + LED Rail (`5V / 2A`)** | `5.0 V DC, 2 A` (`10 W`, e.g. Mean Well `RS-15-5`) | MCU (`0.25 A`) + `74AHCT125` & sensors (`0.10 A`) + Pi Zero 2 W logger (`0.55 A` peak) + `4×` diffused RGB LED caps (`0.24 A` max) + Bay E pocket wash LED (`0.45 A`) | `~0.9–1.2 A` (`4.5–6.0 W`) | `~1.6 A` (`8.0 W`) all-white LED + Pi boot spike | **`25%` continuous headroom** |

*(Note: If **Option C — 12V L12-P** is selected after dummy-rig testing, the drive rail becomes `12V / 3A` (`36 W`) feeding 4× L298N/DRV8871 or LAC channels while preserving the isolated `5V / 2A` logic+LED rail.)*

---

## 6. Routing, Limits, Watchdogs & Mechanical/Electrical Protection

1. **Power/Data Routing & Flexible Hinge Service Loops:**
   - Each fragment carries only low-voltage `5V` diffused RGB LED wires (`3-core 26 AWG ultra-flex silicone`) across the `+X` hinge pivot.
   - Wires route through a **U-shaped coaxial hinge service loop** (bend radius `>= 8×` cable OD, PEEK/nylon helical wrap, anchored on both stationary cliff block and `_CaptiveArm`) so `0° -> 94°` cycling creates zero tensile pull or pinch. `6V` servo leads remain stationary inside the enclosed cabinet.
2. **Single-Axis Restricted-Speed Homing & Independent End-Limits:**
   - On startup or fault clear, the MCU executes **single-axis sequential homing** (`E_Frag_01` → `02` → `03` → `04` one at a time) at restricted angular velocity (`<= 15°/s`).
   - Rest (`0.0°`) and over-travel (`hard_stop`) positions are verified by **independent microswitch / optical end-limit switches** on the stationary bracket, separate from the servo's internal potentiometer.
3. **Current-Sense Stall & Angle-Disagreement Latching Trip:**
   - **Over-current / stall trip:** `I_axis > 1.4 A` sustained for `> 150 ms` (normal moving draw `0.4–0.8 A`).
   - **Angle-disagreement trip:** `|θ_cmd - θ_sensor| > 6.0°` for `> 200 ms` (catches stripped gears, slipped belt/horn, broken linkage, or external obstruction).
   - Either trip **latches open the drive enable & hardware safety MOSFET/relay** and reports the faulting axis to the Pi Zero 2 W logger; motion cannot resume until manually reset.
4. **Release / Shear Protection:**
   - Drive coupling incorporates a **calibrated shear pin / slip-clutch insert** between the 1.5:1 reduction output and hinge shaft, set at `~0.45–0.55 N·m` (above `0.22 N·m` peak operating load, below fragment/gearbox fracture threshold).
5. **Tool-Fixed Front Guard + Interlocked Service Guard (Hardware Cutoff):**
   - **Visitor side (`-Y` / water trough edge):** Enclosed by a **tool-fixed polycarbonate/anodised guard** (tamper-resistant Torx/hex screws; max opening `<= 4 mm` per BS EN ISO 13857 finger-probe clearance).
   - **Rear/under-cabinet service door:** Fitted with a **positively-driven dual-channel mechanical safety interlock switch** wired **in hardware series with the `6V` drive-rail contactor/relay coil** — opening the service hatch **cuts all motor energy independent of MCU or Pi software**.
6. **250 ms Heartbeat Watchdog & Power-Loss Safe State:**
   - MCU enables an internal **hardware watchdog (`<= 250 ms`)** and monitors a `100 ms` periodic heartbeat from the Pi Zero 2 W show clock. If the heartbeat lapses for **`> 250 ms`**, the MCU drops its hardware drive-enable output (`6V` relay opens).
   - **Power-loss safe state:** Removing `6V` drive energy causes balanced fragments to settle gently via rear counterweight + viscous/friction hinge damping against cushioned `0°` or `_HardStop` rests — **zero unrestrained drop or snap-back**.

---

## 7. UK GBP Parts BOMs *(Parts Only — Labour & Distributed Scaling Separated)*

*Prices are indicative UK ex-VAT component budgets (Farnell / RS Components / Pimoroni / The Pi Hut / AliExpress-UK equivalents); **all fabrication, wiring, software, and QA labour is explicitly excluded and listed separately.***

### BOM A — 1-Fragment Dummy Rig (Bench Validation Unit)
| Item | Qty | Est. Unit (£) | Subtotal (£) | Purpose |
|---|---:|---:|---:|---|
| 6V Metal-Gear Digital Servo (`SER0063` / `DS3218`) | 1 | 18.00 | 18.00 | Candidate rotary actuator |
| 1.5:1 GT2/HTD-3M Pulleys + Belt + Shaft Bearings (`608ZZ`) + `6 mm` SS Shaft | 1 set | 22.00 | 22.00 | Captive hinge + 1.5:1 reduction |
| Brass Counterweight + Shear Pin Coupling + Hard-Stop Bracket | 1 set | 14.00 | 14.00 | CoM `<= 120 mm` balance & over-travel stop |
| Hollow SLA/FDM Test Fragment + Frosted LED Cap + Silicone Flex Lead | 1 | 18.00 | 18.00 | `<= 0.130 kg` representative moving mass |
| `Raspberry Pi Pico 2` + `74AHCT125` + `INA219` + `AS5600` + Microswitches (×2) | 1 set | 24.00 | 24.00 | PWM, current/angle trip, end-limits |
| Bench `6V` + `5V` Dual Lab/DIN PSU + Relay + E-Stop / Guard Interlock Switch | 1 set | 42.00 | 42.00 | Hardware energy cutoff & safety loop |
| MDF/Extrusion Bench Frame + Tool-Fixed Polycarbonate Test Guard | 1 | 28.00 | 28.00 | Captive enclosure & probe check |
| **BOM A Parts Total (1-Fragment Dummy Rig)** | | | **£166.00** | *Excludes ~8–12 h bench assembly & test labour* |

### BOM B — 1 Representative 4-Fragment Bay E Prototype (`E_Frag_01..04`)
| Item | Qty | Est. Unit (£) | Subtotal (£) | Purpose |
|---|---:|---:|---:|---|
| 6V Metal-Gear Digital Servo (`DFRobot SER0063` / `DS3218`) | 4 | 18.00 | 72.00 | 4× independent axes (`E_Frag_01..04`) |
| 1.5:1 Reduction Gear/Belt Kits + 8× Flanged Bearings + 4× `6 mm` SS Shafts | 4 sets | 20.00 | 80.00 | Captive dual-bearing hinges |
| Rear Counterweights + Brass Hard-Stops + Shear Couplings | 4 sets | 12.00 | 48.00 | CoM `<= 120 mm`, hard stops, shear protection |
| 4× Sculpted Fragments (`E_Frag_01..04`) + 4× Diffused RGB LED Caps + Silicone Loops | 4 sets | 20.00 | 80.00 | Exact `9.52 mm` min gap scenic shells |
| `Raspberry Pi Pico 2` (or `ESP32-S3`) + `74AHCT125` + Custom Perf/Carrier PCB | 1 | 22.00 | 22.00 | Deterministic motion & LED controller |
| `4× INA219` Current Sensors + `4× AS5600` Angle Encoders + `8×` Limit Switches | 1 set | 46.00 | 46.00 | Per-axis stall, angle-disagreement & limits |
| `Raspberry Pi Zero 2 W` + SD Card + USB/UART Isolator | 1 | 24.00 | 24.00 | Show-clock host & telemetry logger ONLY |
| Mean Well `6V/10A` PSU (`LRS-75-6`) + `5V/2A` PSU (`RS-15-5`) | 1 pair | 36.00 | 36.00 | Isolated `6V/10A` drive + `5V/2A` logic/LED |
| Dual-Channel Service Interlock Switch + Safety Contactor/MOSFET + DIN Fuses | 1 set | 38.00 | 38.00 | Software-independent energy cutoff |
| Bay E Water-Trough Tray, Pocket Wash LED, Tool-Fixed Front Guard & Service Hatch | 1 set | 65.00 | 65.00 | Captive cabinet & visitor guard |
| **BOM B Parts Total (4-Fragment Bay E Prototype)** | | | **£511.00** | *Excludes ~24–32 h fabrication, wiring & soak-test labour* |

*(Optional Linear Actuator Delta for BOM B: swapping `4×` `SER0063` + 1.5:1 belts for `4× Actuonix L12-P` + `12V/3A` PSU + `4×` H-bridges adds roughly `+£180–£220` to BOM B parts.)*

### BOM C — 8-Bay Scaling (`Bays A–H` — Distributed Architecture)
**Scaling Architecture:** Do **NOT** power 8 bays (`32` axes) from one central `6V/80A` bus (severe `I²R` voltage drop, brownout resets, and arc-fault energy). Instead, **scale via distributed per-bay modules** sharing only a `230V AC` fused spur + `RS-485/Ethernet` show-clock sync bus:
- **Distributed PSU Scaling:** `1×` local `6V/10A` + `5V/2A` PSU pair per articulated bay (or `1× 6V/15A` shared cleanly across an adjacent bay pair with local `10 A` fusing), keeping `6V` feeder runs `< 0.5 m`.
- **Two Deployment Scenarios (Parts Only):**
  - **Scenario C1 (Bay E Active Only + 7 Stationary Bays A–D, F–H):** `1×` BOM B (`£511`) + passive cliff shells & enclosure framing (`~£420`) = **`~£931` parts** (matches current R0.8 exhibition cue scope).
  - **Scenario C2 (All 8 Bays Articulated — 32 Fragments, 8× Distributed Bay Controllers):**
    - `8×` Bay mechanical/actuator/sensor/MCU/guard sub-assemblies (`8 × £451` excl. Pi Zero 2 W & PSU pair) = **`£3,608`**
    - `8×` Distributed `6V/10A` + `5V/2A` PSU pairs + AC distribution/RCBO (`8 × £36 + £95`) = **`£383`**
    - `1×` Master Show-Clock Pi (`Pi Zero 2 W` / Pi 4) + `8×` RS-485 transceivers + global E-Stop safety relay loop = **`£145`**
    - **BOM C2 Parts Total (All 8 Bays Articulated):** **`~£4,136` parts**
- **Explicitly Separated Labour & Commissioning Budget (NOT in Parts BOMs):**
  - Mechanical machining, scenic shell finishing, harness assembly, PAT/electrical safety inspection, and 48-hour endurance soak testing must be budgeted separately (indicatively **`~24–32 hours` for 1-bay Bay E prototype**; **`~110–150 hours` for full 8-bay articulated build**).

---

## 8. Final Safety Sign-Off Gate

> [!IMPORTANT]
> **No procurement of production quantities or public exhibition opening is authorised from this specification alone.** Physical sign-off requires: (1) measured stall & thermal rise on the 1-fragment dummy rig over `10,000` cycles, (2) verified `< 250 ms` watchdog and hardware guard-interlock drop-out oscilloscope trace, and (3) independent UK electrical safety & BS EN ISO 13857 pinch/guard inspection on the completed physical bench unit.
