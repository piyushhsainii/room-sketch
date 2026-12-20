# Building RoomSketch in public

Eight founder updates over four weeks. Publish one topic every Tuesday and Thursday, starting on the first Tuesday after the first two captures are ready. Use 10 am IST for LinkedIn and 7 pm IST for X as a starting experiment. Each platform gets the same visual. Review replies on Friday and use one recurring question to shape the next recording.

| Week | Tuesday | Thursday |
| --- | --- | --- |
| 1 | 01 · Developer bedroom · Walk the route | 02 · Studio · Calibrate a sketch |
| 2 | 03 · Headquarters · Preview an AI build | 04 · Headquarters · Walk to the pitch room |
| 3 | 05 · Cabin · Change the roof | 06 · Courtyard villa · Frame a view |
| 4 | 07 · Studio · Protect a draft | 08 · All five · Choose the next test |

## Recording checklist

Use the planned showcase builds once available. These are scripts for future footage. Check each detail against the actual scene and deployed controls before posting. Use a scratch copy for changes and keep originals private. Record only founder-owned material cleared for display. Crop out account details, URLs, private prompts and tokens. Never expose a private project link. Capture a clean 1080p screen recording with readable controls, add captions, and hold the result for two seconds. Only copy the X or LinkedIn paragraphs into the post.

## 01 · The chair test

**X**

The first thing I do in a bedroom design is pull the desk chair back. Can I still get from the door to the bed? In RoomSketch I move the chair on the plan, then walk the route in 3D. What’s the first thing you’d test?

**LinkedIn**

I used to look at a bedroom plan and ask whether the desk would fit. Now I ask where the chair goes when someone gets up.

For this developer bedroom, I’m testing two positions for the same chair. I move it away from the desk on the plan, switch to walk mode in RoomSketch and take the same route from the door to the bed.

That short walk gives me a spot to check with a tape measure. What everyday movement would you test in a room this small?

**Capture** · 15 seconds. Show the chair tucked in, move it back in plan view, then cut between two walks from the same doorway. Use the arrow keys. Label both chair positions. Avoid claiming a measured clearance from the walkthrough.

**Source** · [Walk controls](../../components/workspace/WalkModeControls.tsx)

## 02 · Two points on a sketch

**X**

How wide is a wall in a screenshot? I can’t tell from the pixels alone. In RoomSketch I mark both ends of a known wall and enter its length. That gives me a scale for tracing the rest of this studio. Which wall would you pick?

**LinkedIn**

I can resize a screenshot of a floor plan ten times without changing the width of the apartment. That’s a surprisingly useful starting point for designing an import tool.

In RoomSketch I pick two points on the image, then enter the real distance between them. For this studio I’d choose a long, clearly labelled wall. A small slip with the pointer matters less over a long span.

Before tracing the furniture, I’d check a second dimension. A stretched image can still throw the plan off. How do you check the scale of a drawing someone sends you?

**Capture** · 18 seconds. Use a clean plan image from the 400 sq ft studio with two verified dimensions. Zoom in on both clicks, the distance and unit, then the calibrated underlay. Show the second check manually. Total area alone cannot establish the wall length.

**Source** · [Trace import](../../components/workspace/TraceImport.tsx)

## 03 · What happens between a prompt and Save?

**X**

I wanted a way to inspect an AI-designed office before it landed in my projects. RoomSketch’s MCP tools stage a preview first. The save step checks that the build still matches that preview. Here’s the handoff, with the private bits cropped out.

**LinkedIn**

If I inspect one office layout and the assistant changes a meeting room a moment later, which version am I saving?

That question shaped the preview step in RoomSketch. An AI assistant can stage the building through our Model Context Protocol integration. The preview returns a token tied to that build. Saving requires the matching build and token. A revised design needs a fresh preview.

For the startup headquarters, the part I want to inspect first is the route from reception to a meeting room. What would you check before keeping an AI-generated layout?

**Capture** · 20 seconds. Use the original headquarters build recording or approved stills from its actual preview and saved editor view. Zoom in on reception. If the preview is unavailable, use a labelled diagram of the two steps alongside the real editor view. Never replay a save to produce footage.

**Source** · [Workspace preview and save](../../mcp/workspace-build.ts)

## 04 · Can a visitor find the pitch room?

**X**

Our startup office has eight workstations. The seat count was easy to check from above. Now I’m walking from the entrance to the pitch room in RoomSketch. At what point would you need a sign?

**LinkedIn**

Imagine arriving for a pitch just as everyone starts work. Can you find the meeting room without asking someone to move their chair?

I’m looking at Relay, our eight-seat office concept, from two angles. The plan lets me count the desks and trace the central aisle. At eye level I can check whether I can see the meeting room entrance along the way.

Where would you put a sign, or would you change the layout?

**Capture** · 12 seconds. Count the eight desks in the plan, highlight the aisle and cut to the visitor route in walk mode. Pause at the first turn.

**Source** · [Walk controls](../../components/workspace/WalkModeControls.tsx) and [Relay](showcase.md)

## 05 · One roof, two silhouettes

**X**

Same cabin footprint. Same camera. One change to the gable roof in RoomSketch, from 35° to 60°. I’m curious how much the roof alone changes the feel of this place. Which version would you keep?

**LinkedIn**

When I compare two cabin designs, I’m easily distracted by the lighting, the trees or a nicer camera angle. So I’m holding all of those still.

For this RoomSketch experiment I’m changing one number. The gable roof goes from a 35° pitch to 60°. Watch the outline above the end wall as the two versions alternate.

I’m using this as a silhouette study. The structure would need a separate review. Do you prefer the lower profile or the steeper roof?

**Capture** · 10 seconds. Use the mountain cabin with a native gable roof on a scratch copy. Fix the end-on camera with headroom for the taller ridge. Record both pitch values and export a matched A/B cut. If the original uses custom geometry, identify the gable study as a variation.

**Source** · [Roof controls](../../components/ui/RoofControls.tsx) and [roof limits](../../components/workspace/lib/roof-schema.ts)

## 06 · The view from the entrance

**X**

The courtyard is easy to spot from above. Can you see it when you open the front door? I’m taking this RoomSketch villa down to eye level and stopping at the entrance. Would you reveal the garden immediately or around a corner?

**LinkedIn**

There’s a design choice I keep coming back to in a courtyard home. Should you see the garden as soon as you arrive, or discover it a few steps later?

I’m exploring that question in RoomSketch with an Indian courtyard villa. First I look at the plan to find the entrance. Then I switch to walk mode, pause at the threshold and follow the route inside.

That pause is my favourite part of the review. It gives me a chance to see what the doorway frames. Which entrance would you prefer?

**Capture** · 16 seconds. Start overhead with the entrance marked. Cut to the threshold, hold for two seconds and walk toward the courtyard. Keep the actual sightline intact even if the garden is hidden.

**Source** · [Walk camera and movement](../../components/workspace/WalkModeControls.tsx)

## 07 · What does “saved” mean?

**X**

“Saved” leaves a question unanswered. Can I open this room on another device? When RoomSketch stores a guest draft locally, the editor says “Draft saved on this device.” Signing in to save it to an account is a separate step. Is that distinction clear?

**LinkedIn**

Imagine spending lunch rearranging a studio on your laptop, then opening your phone expecting to find the same layout.

That’s why the wording around saving matters to me. In RoomSketch a guest can start sketching before signing in. When local storage succeeds, we say where the draft lives. If storage is unavailable, the editor warns you. Saving to an account is a separate step.

I’m showing the moment between moving a piece of furniture and seeing the save prompt. Where would you expect the editor to explain the difference?

**Capture** · 12 seconds. In a clean signed-out browser profile, use the planned studio as a visual reference and sketch a matching corner in a new guest draft. Label it “Guest draft demo”. Show the local confirmation, click Save and stop before authentication. Never clear an existing browser profile.

**Source** · [Guest draft and save prompts](../../app/projects/new/page.tsx)

## 08 · Pick the next experiment

**X**

Five RoomSketch tests.

1. Bedroom — can I pass the chair?
2. Studio — is the scale right?
3. Office — can visitors find the pitch room?
4. Cabin — which roof pitch?
5. Villa — when do I see the garden?

Pick a number and one thing to change. I’ll test a reply next.

**LinkedIn**

I’ve been using five spaces to decide what to work on next in RoomSketch. Each one gives me a different question to answer.

The developer bedroom makes me think about the chair someone leaves pulled out. The studio makes me check scale. The office makes me follow the aisle to the pitch room. The cabin lets me compare two roof pitches. The courtyard villa makes me stop at the front door.

I’d love a constraint for the next round. Pick one space and change one thing. A bigger desk? A hidden garden entrance? I’ll take one suggestion into the editor and share the comparison.

**Capture** · 15 seconds. Reuse three seconds from each completed test in numbered order. Keep the number visible throughout each shot. Hold until all five clips exist. On Friday select one feasible reply for Series 04 and ask permission before displaying the author’s name or screenshot.

**Source** · Reuse captures 01, 02, 04, 05 and 06.
