const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// Initial game state
let score = 0;
let lastHitPos = { x: canvas.width / 2, y: canvas.height / 2 };
let gameStartTime;
let currentTime;

// Sample Beatmap Data, random tho
const beatmap = [];
for (let i = 1; i <= 100; i++) {
    beatmap.push({
        time: i * 1000, // One circle every second
        x: Math.random() * (canvas.width - 100) + 50,
        y: Math.random() * (canvas.height - 100) + 50,
        isHit: false // New property to track if the note has been hit
    });
}

const circleRadius = 50;
const approachRate = 1000; // Time in ms for approach circle to shrink

// Game Loop
function gameLoop(timestamp) {
    deltaTime = timestamp - currentTime;
    currentTime = timestamp;

    if (gameStartTime === undefined) {
        gameStartTime = currentTime;
    }

    const fixedDeltaTime = 16.67; // Approximately 60 FPS
    let fixedElapsed = 0;

    while (fixedElapsed < deltaTime) {
        update(fixedDeltaTime);
        fixedElapsed += fixedDeltaTime;
    }

    render();
    requestAnimationFrame(gameLoop);
}

// Update Function
function update(fixedDeltaTime) {
    currentTime = performance.now() - gameStartTime;

    if (beatmap.length > 0 && currentTime > beatmap[0].time + 200) {
        lastHitPos = { x: beatmap[0].x, y: beatmap[0].y };
        beatmap.shift();
    }

    for (const note of beatmap) {
        const timeDiff = note.time - currentTime;
        if (timeDiff > 0 && timeDiff < approachRate) {
            const progress = 1 - (timeDiff / approachRate);
            drawCircle(note.x, note.y, progress);
        } else if (timeDiff <= 0 && !note.isHit) {
            // Remove the note if it's outside the approach window and not hit
            beatmap.shift();
        }
    }
}

// Render Function
function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    drawFollowLines(currentTime);

    beatmap.forEach((note, index) => {
        const timeDiff = note.time - currentTime;
        if (timeDiff > 0 && timeDiff < approachRate) {
            const progress = 1 - (timeDiff / approachRate);
            drawCircle(note.x, note.y, progress);
        } else if (timeDiff <= 0 && !note.isHit) {
            // Remove the note if it's outside the approach window and not hit
            beatmap.shift();
        }
    });
}

// Draw Circle Function
function drawCircle(x, y, progress) {
    ctx.beginPath();
    ctx.arc(x, y, circleRadius, 0, Math.PI * 2);
    ctx.strokeStyle = "white";
    ctx.lineWidth = 3;
    ctx.stroke();

    const ringRadius = circleRadius + (1 - progress) * 100;
    if (ringRadius > circleRadius) {
        ctx.beginPath();
        ctx.arc(x, y, ringRadius, 0, Math.PI * 2);
        ctx.strokeStyle = "cyan";
        ctx.lineWidth = 2;
        ctx.stroke();
    }
}

// Draw Follow Lines Function
function drawFollowLines(currentTime) {
    ctx.strokeStyle = "rgba(255, 255, 255, 0.3)";
    ctx.setLineDash([5, 10]);
    ctx.lineWidth = 2;

    const nextNote = beatmap[0];
    if (nextNote && currentTime > nextNote.time - approachRate) {
        ctx.beginPath();
        ctx.moveTo(lastHitPos.x, lastHitPos.y);
        ctx.lineTo(nextNote.x, nextNote.y);
        ctx.stroke();
    }
}

// Click Event Handler
canvas.addEventListener('mousedown', (e) => {
    const mouseX = e.clientX;
    const mouseY = e.clientY;
    currentTime = performance.now() - gameStartTime;

    let hitNoteIndex = -1;
    beatmap.forEach((note, index) => {
        const dist = Math.hypot(mouseX - note.x, mouseY - note.y);
        const timeDiff = currentTime - note.time;

        if (dist < circleRadius && timeDiff >= 0 && timeDiff <= approachRate) {
            lastHitPos = { x: note.x, y: note.y };
            score += 300;
            document.getElementById('score').innerText = `Score: ${score}`;
            note.isHit = true; // Mark the note as hit
        } else if (timeDiff > approachRate || timeDiff < 0) {
            // If the user clicks outside the approach window or before the circle appears, remove the note
            beatmap.shift();
        }
    });

    if (hitNoteIndex !== -1) {
        beatmap.splice(hitNoteIndex, 1);
    }
});

// Initialize game loop
gameLoop();
