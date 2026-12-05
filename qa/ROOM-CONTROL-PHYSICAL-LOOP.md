# ANT-021 Act 1 · Lighting and sound bench handoff

Start with one concealed West RGBW insert, one dry Perspex waterline sample and two powered speakers. Use the browser desk to audition light and stereo headphone sound. The lighting player below can drive the two DMX lines. Installed speaker routing is a separate bench build.

## Play and programme the loop

1. Open **Show automation**, name a run, use **Record** or **Add current settings** to set cues, and choose **Export run**. From the installation brief checkout, try the supplied demo or pass the exported JSON path to the same player. The player includes the R0.8 v02 wall patch and phase looks.

   ```sh
   node qa/lighting-loop.mjs --self-test
   node qa/lighting-loop.mjs dist/media-review/room-console-demo.json
   ```

2. The default dry run validates and evaluates the run, prints a DMX payload checksum and shows sample slots. It opens no sockets. The player uses **30 fps at 1×**, with exported **frame 0 = 00:00:00:00**. Older 1-based lighting sheets use frame 1 for the same instant. The player applies saved changes at their frame, holds them until updated, and evaluates the phase looks and the LED track’s phase, dimming fade and colour from the show clock. Room desk overrides apply at their frame. In Perspex, manual level/surge/tint produce the low/mid/high effect. **Follow ice cue** takes its timing and colour from the eight-scene score. The physical acrylic finish is fixed.
3. For a wired bench only, close any other lighting sender, verify the gateway’s two port maps and use its actual IPv4 address in place of this example. Omit `--repeat` for one pass. Ctrl+C and normal completion send a blackout on active outputs. Configure independent output-loss blackout on the gateway and decoders for a lost connection or forced stop.

   ```sh
   node qa/lighting-loop.mjs my-run-automation.json --artnet 192.168.50.20 --repeat
   ```

The player outputs the 13 West segments, one circuit per E01/E02/W01 recess, and one three-band Perspex sample responding to the West waterline command. A missing track leaves its separate output untouched, and unused wall slots in the fixture footprint are zero. Individual East/W01 model emitters, scenic LX, practicals and ice nodes have no address in this bench player. The exported sound settings replay in the browser. The player currently has no multichannel audio output. [Wall patch](../../R0.8-Execution-Review-v02/support/lighting/wall-lighting-patch.csv) · [Phase fades](../../R0.8-Execution-Review-v02/support/lighting/wall-phase-looks.csv)

The legacy Bay E release markers **3901, 4021, 4141** leave the concealed-wall default steady. The browser water impact effects use legacy cue frames **3938, 4060, 4182**. Use the separate pixel and guarded-bench path to test the legacy caps. [Legacy RGB cue](../../R0.8-Execution-Review-v02/support/lighting/bay-e-cues-30fps.csv) · [Review audio markers](../dist/review-sound.js)

## Patch and fixtures

Run Ethernet from the cue computer to an isolated DMX gateway on a dedicated wired show network. Select **Art-Net** for this player. The existing patch also documents the equivalent sACN universes for a compatible controller. Use 1-based DMX slots, shielded DMX cable, a daisy chain with the last receiver terminated, and an isolated splitter if branching. Select 8-bit RGBW profiles and check channel order with single-colour steps before mixing whites and blues.

| Circuit | Patch and physical sample |
| --- | --- |
| Concealed wall `WALL-ISO-1` | Existing **sACN U11** or **Art-Net Port-Address 10** (Net 0, Sub-Net 0, Universe 10). WEST-01–09 occupy slots **1–36**, WEST-10–13 **37–52**, E01 **61–64**, E02 **65–68**, W01 **69–72**. Leave 53–60 zero. Use 24 V common-positive RGBW COB in aluminium with opal cover and a matte-black cutoff lip. Mix a neutral-white rim, a cooler inward return and a dark throat. |
| Perspex waterline | Proposed spare output **sACN U12** or **Art-Net Port-Address 11** (Net 0, Sub-Net 0, Universe 11). Prototype low/mid/high RGBW bands at **1–4 / 5–8 / 9–12** on one sample with a separate decoder and protected 24 V supply. Crossfade up or down the bands and run a brief brighter surge, then settle. Test clear, clouded white and blue Perspex for edge pickup and spill. Add zones across the width if the sample needs a travelling crest. Label this dry scenic effect illustrative and keep it separate from measured sea-ice visuals. |
| LX01–LX08 and practicals | Keep the inherited scenic fixture positions and the existing control path. Identify actual fixture modes and addresses before adding a gateway output for LX, station lamps, island and other practicals. Keep the front picture on its video path. |
| Legacy Bay E optical caps | Separate 5 V RGB at GP19. Pixel indices **0/1/2** address E-F01/02/03. Index **3** stays black. Use fixed diffused cap samples for an LED-only test. The current vertical 800-node digital field needs its own physical controller and distribution design. |

[Wall optical detail sheet](../../R0.8-Execution-Review-v02/support/lighting/concealed-optical-details.pdf) · [Perspex review controls](../dist/wall-water.js)

## Sound and UK bench kit

Route **coastal wind, open bay and sheltered camp** as separately trimmable beds. Route **A–H local effects and Bay E impacts** to their nearest speakers. Use outputs 1–2 for two distinct bed positions and 3–4 for sheltered camp and a rear/Bay E local speaker as channels are added. Test first with two powered speakers and four selectable buses. The installed layout needs more local outputs where the walk test shows adjacent cues blending. Keep the beds low, use clean fades and walk between stations to check that local detail falls away. Use balanced line outputs with per-zone trim and limiting. [Source positions and mix](../dist/review-sound.js)

Bench candidates are a laptop and small wired switch, ENTTEC ODE Mk3 two-port node, Sunricher SR-2108B-M12 12-output RGBW decoder per sample circuit, 24 V RGBW COB with 4000 K white, aluminium opal profiles, cutoff sheet, acrylic offcuts, protected 24 V supplies, DMX terminator, and a Focusrite Scarlett 4i4 with balanced leads and powered monitors. A 24 V/2 A supply per small sample is a planning class, assuming each branch including the decoder stays within measured thermal and current margins. The full concealed-wall patch uses 36/24/12-output banks and separate West and pocket supplies. Confirm model firmware, output modes and driver availability against the selected UK stock. [Gateway](https://www.enttec.com/product/dmx-ethernet/ode-mk3-dmx-ethernet-converter/) · [Wall parts and load basis](../../R0.8-Execution-Review-v02/support/lighting/README.md) · [Audio interface](https://focusrite.com/products/scarlett-4i4)

## Bench sign-off

1. **Patch and optics.** Solo each wired output, test R/G/B/W separately and check the inactive slots. Capture fixed-exposure on/off views from standing, seated and oblique positions. Verify the frost rim and dark throat, a visibly rising and falling waterline, no direct diode view and no spill into neighbouring fixtures. Record temperature, current and far-end loaded voltage. Use the wall proposal’s under-3% voltage-drop target.
2. **Timing and spatial sound.** Log the cue frame and record DMX output, light onset and audio onset on a shared capture. Repeat the loop and compare measured delay and drift. Solo each audio bus, check the intended speaker and walk the listener path. Record any dropout, unintended repeat or wrong speaker.
3. **Failure and separation.** Set the gateway and decoder loss modes so DMX loss produces blackout on the isolated bench. Verify the behaviour through both devices, including when Ethernet disappears but DMX remains connected. Mute timed audio events after a host fault. Test network pull, host kill, node reboot and restored power. Restart at a known frame by operator action. Keep the bench de-energised on the motion side. Show Ethernet, wall DMX, LED power and sound controls have no route to drive enable. The guarded Bay E study retains its independent stop/guard loop, 6 V motor cut, separate 5 V logic/RGB and 24 V safety-control rails, deliberate local reset/arm and an independent watchdog with a 250 ms maximum dropout time to verify. [Guarded bench wiring](../../R0.8-Execution-Review-v02/support/electrical/BENCH-ELECTRICAL.md)

The player self-test verifies packet bytes, the West segment isolation, the phase fade and the Perspex band change without a network connection. The support pack records passing offline patch and legacy pixel comparisons. Physical DMX, thermal, optical, acoustic and fault results remain untested. Record the fixture modes, cue revision and pass/fail evidence from the wired bench. [Offline verification](../../R0.8-Execution-Review-v02/support/lighting/verification.json)
