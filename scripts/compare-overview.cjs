// Recalculate the paired run from its profile, PNGs and optional Windows GPU log.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

function compare(directory) {
    const file = name => path.join(directory, name)
    const {cases} = JSON.parse(fs.readFileSync(file('profile.json'), 'utf8'))
    const samples = fs.existsSync(file('gpu.log')) ? fs.readFileSync(file('gpu.log'), 'utf8')
        .trim().split(/\r?\n/).map(line => line.split(' '))
        .filter(([time,,dedicated,shared]) => Number.isFinite(Date.parse(time)) && Number.isFinite(+dedicated + +shared)) : []

    function measure(walls) {
        const run = cases.find(c => c.walls === walls)
        const image = file(walls ? 'batched.png' : 'individual.png')
        const start = fs.statSync(image).mtimeMs
        const rows = samples.filter(([time]) => Date.parse(time) >= start && Date.parse(time) < start + 7000)
        const peak = index => Math.max(...rows.map(row => Number(row[index]))) / 1048576
        return {
            ...run,
            pngSHA256: crypto.createHash('sha256').update(fs.readFileSync(image)).digest('hex'),
            sampleStartUTC: new Date(start).toISOString(),
            samples: rows.length,
            peakDedicatedMiB: rows.length ? peak(2) : null,
            peakSharedMiB: rows.length ? peak(3) : null,
        }
    }
    const before = measure(false), after = measure(true)
    const summary = {
        before, after,
        identicalSettledImage: before.pngSHA256 === after.pngSHA256,
        sameWorkload: ['renderer','width','height','floors','quality','point_lights','spot_lights','average_triangles']
            .every(key => before[key] === after[key]),
        targetMet: after.p95_ms <= 33.3,
    }
    fs.writeFileSync(file('comparison.json'), JSON.stringify(summary,null,2))
    console.log('Comparison', summary.identicalSettledImage, summary.sameWorkload, summary.targetMet)
    return summary
}
module.exports = compare
if (require.main === module) compare(process.argv[2])
