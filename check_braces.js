
const fs = require('fs');
const content = fs.readFileSync('src/App.tsx', 'utf8');

function checkBraces(str) {
    let stack = [];
    let lines = str.split('\n');
    for (let i = 0; i < lines.length; i++) {
        let line = lines[i];
        for (let j = 0; j < line.length; j++) {
            let char = line[j];
            if (char === '{') stack.push({char, line: i + 1});
            else if (char === '}') {
                if (stack.length === 0) {
                    console.log(`Unmatched } at line ${i + 1}`);
                    return false;
                }
                stack.pop();
            }
        }
    }
    if (stack.length > 0) {
        let last = stack.pop();
        console.log(`Unmatched { at line ${last.line}`);
        return false;
    }
    console.log("Braces match!");
    return true;
}

checkBraces(content);
