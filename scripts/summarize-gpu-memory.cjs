const fs = require('node:fs')
const path = require('node:path')

// Bound each stage using the profiler's output timestamps. Times and counts
// are approximate because Windows refreshes the process counters periodically.
function summarize(directory) {
    const file = name => path.join(directory, name)
    const rows = fs.readFileSync(file('gpu.log'),'utf8').trim().split(/\r?\n/)
        .map(line => line.split(' '))
        .map(([time,,dedicated,shared]) => [Date.parse(time),dedicated/1048576,shared/1048576])
        .filter(row => row.every(Number.isFinite))
    if (!rows.length) throw Error('GPU process counters unavailable')
    function stats(samples) {
        if (!samples.length) return {samples:0}
        const dedicated = samples.map(row => row[1]).sort((a,b) => a-b)
        return {
            samples:samples.length,
            dedicatedPeak:dedicated.at(-1),
            sharedPeak:Math.max(...samples.map(row => row[2])),
            dedicatedMedian:dedicated[Math.floor(samples.length/2)],
        }
    }
    const summary = {all:stats(rows),orbit:JSON.parse(fs.readFileSync(file('orbit.json'),'utf8'))}
    let start = 0
    for (const [stage,name] of Object.entries({loading:'warm',idle:'steady',editing:'editing',captureAndRetry:'reset',orbitMemory:'orbit'})) {
        const end = fs.statSync(file(name+'.json')).mtimeMs
        summary[stage] = stats(rows.filter(row => row[0] > start && row[0] <= end))
        start = end
    }
    return summary
}
module.exports = summarize
if (require.main === module) console.log(JSON.stringify(summarize(process.argv[2]),null,2))
