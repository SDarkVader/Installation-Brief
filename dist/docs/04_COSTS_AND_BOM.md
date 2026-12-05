# ANT-021 R0.8 — Consolidated UK GBP Cost & BOM Reference

> [!CAUTION]
> **No Procurement Claim from Digital Review:** All component costs below are indicative ex-VAT UK bench-prototyping estimates for engineering budgeting (`evidence/CAPTIVE_CALVING_BENCH.md`). **No hardware purchase, vendor contract, or production release is authorised from 3D CAD/Blender renders alone.**

---

## 1. Cost Summary Overview (UK GBP, Ex-VAT, Parts vs Labour Separated)

| Build Stage | Scope | Parts Subtotal (£) | Excluded Labour Estimate | Notes |
|---|---|---:|---:|---|
| **Stage 1: 1-Axis Dummy Rig** | Single captive hinge (`CoM <= 120 mm`, `1.5:1` reduction, stall/angle trip, service-loop flex test, test guard) | **£166.00** | ~8–12 hours | Validates `SER0063`/`DS3218` vs `L12-P` before multi-axis build |
| **Stage 2: 1 Representative 4-Fragment Bay E Prototype** | Complete `E_Frag_01..04` bench unit (`6V/10A` + `5V/2A` rails, `Pico 2` + `Pi Zero 2 W`, sensors, dual-ch guard interlock) | **£511.00** | **~24–32 hours** | Core exhibition proof rig (`+£180–£220` if `12V L12-P` chosen) |
| **Stage 3A: 8-Bay Build (Bay E Active Only)** | `1×` Bay E articulated (`£511`) + `7×` stationary cliff shells & framing (`~£420`) | **~£931.00** | ~45–60 hours | Matches current R0.8 cue scope |
| **Stage 3B: 8-Bay Scaling (All 8 Bays Articulated — 32 Axes)** | `8×` Bay mechanical/MCU/sensor/guard modules (`8 × £451`) + `8×` distributed PSU pairs & AC dist (`£383`) + master sync/E-stop (`£145`) | **~£4,136.00** | ~110–150 hours | Distributed PSUs prevent `6V/80A` central bus drop; zero PSU double-counting |
| **Companion Industrial Safety Bay E Build (`support/` Ref)** | Full UK industrial safety-equipped Bay E prototype (`Pilz PNOZ s4 750104`, dual `Schneider LC1D18BD`, `PS24`, `QS1`, opto `D2F-01L`, `WALL-ISO-1` `Arc LED 24V` + sACN) | **£5,728–£6,399** | *Separate* | **Flag:** Exceeds `£5,000` cap when full industrial `PNOZ s4` + dual `LC1D18BD` guarding + `WALL-ISO-1` DMX/sACN are included in single-bay scope |

---

## 2. Detailed Line-Item BOMs

### 2.1 Stage 1 — 1-Fragment Dummy Rig (Parts Only)
| Category | Component | Qty | Unit (£) | Total (£) |
|---|---|---:|---:|---:|
| Actuator | `6V` Metal-Gear Digital Servo (`DFRobot SER0063` / `DS3218`) | 1 | 18.00 | 18.00 |
| Drivetrain | `1.5:1` HTD-3M/GT2 pulleys + belt + `608ZZ` bearings + `6 mm` SS shaft | 1 set | 22.00 | 22.00 |
| Captive Balance | Brass counterweight + calibrated shear coupling + hard-stop bracket | 1 set | 14.00 | 14.00 |
| Scenic Test Piece | Hollow SLA/FDM test fragment (`<= 0.130 kg`) + frosted LED cap + silicone flex lead | 1 | 18.00 | 18.00 |
| Control & Sensing | `Raspberry Pi Pico 2` + `74AHCT125` + `INA219` + `AS5600` + `2×` limit switches | 1 set | 24.00 | 24.00 |
| Power & Cutoff | Bench `6V`/`5V` PSU + safety relay + E-Stop / interlock switch | 1 set | 42.00 | 42.00 |
| Frame & Guard | Bench frame + tool-fixed polycarbonate probe guard | 1 | 28.00 | 28.00 |
| **Total (Parts)** | | | | **£166.00** |

### 2.2 Stage 2 — 1 Representative 4-Fragment Bay E Prototype (`E_Frag_01..04`, Parts Only)
| Category | Component | Qty | Unit (£) | Total (£) |
|---|---|---:|---:|---:|
| Actuators | `6V` Metal-Gear Digital Servo (`DFRobot SER0063` / `DS3218`) | 4 | 18.00 | 72.00 |
| Drivetrain | `1.5:1` reduction kits + `8×` flanged bearings + `4× 6 mm` SS shafts | 4 sets | 20.00 | 80.00 |
| Captive Balance | Rear counterweights (`CoM <= 120 mm`) + brass hard stops + shear couplings | 4 sets | 12.00 | 48.00 |
| Scenic & Optics | Sculpted `E_Frag_01..04` shells + diffused RGBW LED caps + silicone hinge loops | 4 sets | 20.00 | 80.00 |
| Motion MCU | `Raspberry Pi Pico 2` (or `ESP32-S3`) + `74AHCT125` + carrier PCB | 1 | 22.00 | 22.00 |
| Safety Sensing | `4× INA219` current shunts + `4× AS5600` encoders + `8×` microswitches | 1 set | 46.00 | 46.00 |
| Show Host/Logger | `Raspberry Pi Zero 2 W` + industrial SD card + UART isolator *(logger ONLY)* | 1 | 24.00 | 24.00 |
| Isolated PSUs | Mean Well `6V/10A` (`LRS-75-6`) + `5V/2A` (`RS-15-5`) | 1 pair | 36.00 | 36.00 |
| Safety Loop | Dual-channel service guard interlock + hardware contactor/MOSFET + DIN fuses | 1 set | 38.00 | 38.00 |
| Enclosure | Bay E water trough, pocket wash LED, tool-fixed front guard & service hatch | 1 set | 65.00 | 65.00 |
| **Total (Parts)** | | | | **£511.00** |

### 2.3 Stage 3B — 8-Bay Articulated Scaling Breakdown (`32` Fragments, Distributed PSUs)
To avoid double-counting the `£36` local PSU pair and `£24` host Pi from BOM B, per-bay module cost is **`£511 - £36 - £24 = £451/bay`**:

| Cost Line | Calculation | Subtotal (£) |
|---|---|---:|
| `8×` Articulated Bay Mechanical / MCU / Sensor / Guard Modules | `8 × £451.00` (excludes PSU pair & Pi Zero 2 W) | **3,608.00** |
| `8×` Distributed Local PSU Pairs (`6V/10A` + `5V/2A`) + Mains RCBO/Dist | `(8 × £36.00) + £95.00` | **383.00** |
| `1×` Master Show-Clock Pi + `8×` RS-485 Transceivers + Global E-Stop Loop | Master bus & central safety relay | **145.00** |
| **8-Bay Articulated Parts Total** | | **£4,136.00** |

---

## 3. Explicitly Excluded Cost Items (Separate Budgets)
- **Workshop & Engineering Labour:** ~`24–32 h` for Bay E prototype; ~`110–150 h` for 8-bay articulated build (CNC/SLA finishing, harness crimping, firmware tuning, 48-hour endurance soak test).
- **Room Joinery & Scenic Fit-Out:** Quarter-sawn oak alcove/island/cabinet joinery, blackened-bronze surrounds, low-iron museum glass overguard, carved-ice CNC/foam wall fissures (`E01`, `E02`, `W01`), and `24V` DMX architectural lighting (quoted separately by scenic/electrical contractors).
- **Compliance & Certification:** UK PAT / BS 7671 electrical test sign-off and independent BS EN ISO 13857 machine-guarding inspection.
