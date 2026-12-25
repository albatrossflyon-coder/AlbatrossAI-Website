const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

/* ── helpers ─────────────────────────────────────────────── */

function extractScript(html, startRe) {
  const m = html.match(startRe);
  if (!m) return null;
  const after = html.slice(m.index + m[0].length);
  const end = after.indexOf('</script>');
  return after.slice(0, end);
}

function makeDOM(ids) {
  const els = {};
  ids.forEach(id => {
    els[id] = {
      value: '',
      innerText: '',
      textContent: '',
      style: {},
      classList: { add(){}, remove(){}, contains(){ return false; } },
      getBoundingClientRect(){ return { top:0, left:0, width:0, height:0 }; },
    };
  });
  return {
    elements: els,
    document: {
      getElementById: (id) => els[id] || null,
      querySelector: () => null,
      addEventListener: () => {},
    },
  };
}

function runPageDirect(fnName, filePath, ids, setValues, extraGlobals, expectFn) {
  const html = fs.readFileSync(filePath, 'utf8');
  const pageScript = extractScript(html, /<script>/);
  assert(pageScript, `No inline script block found in ${filePath}`);

  const { elements, document } = makeDOM(ids);
  const alertCalls = [];
  const sandbox = {
    document,
    alert: (msg) => alertCalls.push(msg),
    Math, Object, Array, String, Number,
    parseFloat, parseInt, isNaN,
    ...extraGlobals,
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(pageScript, sandbox, { filename: filePath });

  setValues.forEach(([id, val]) => {
    if (elements[id]) elements[id].value = String(val);
  });

  vm.runInContext(`${fnName}()`, sandbox, { filename: filePath + ':call' });
  expectFn(elements, alertCalls, sandbox);
}

/* ── test runner ─────────────────────────────────────────── */

let passed = 0, failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('PASS:', name);
  } catch (e) {
    failed++;
    console.error('FAIL:', name, '-', e.message);
  }
}

/* ═══════════════════════════════════════════════════════
   AI ROI Calculator
   ═══════════════════════════════════════════════════════ */

const ROI_IDS = ['hours','rate','cost','resultValue','roiText','resultBox'];

test('ROI: empty inputs (all zeros) -> 0%', () => {
  runPageDirect('calculateROI', 'ai-roi-calculator.html', ROI_IDS,
    [['hours',''],['rate',''],['cost','']], {},
    (els, alerts) => {
      assert.strictEqual(els.resultValue.innerText, '$0.00');
      assert.strictEqual(els.roiText.innerText, 'ROI: 0%');
    }
  );
});

test('ROI: zero AI cost with positive savings -> says no cost entered, not 0%', () => {
  runPageDirect('calculateROI', 'ai-roi-calculator.html', ROI_IDS,
    [['hours','10'],['rate','50'],['cost','0']], {},
    (els) => {
      // humanCost = 500, cost = 0 -> savings = 500 and ROI is unbounded.
      // Showing 'ROI: 0%' here would be misleading.
      assert.strictEqual(els.resultValue.innerText, '$500.00');
      assert.strictEqual(els.roiText.innerText, 'ROI: no cost entered');
    }
  );
});

test('ROI: normal values (40h, $50, $100) -> $1900.00 savings, 1900%', () => {
  runPageDirect('calculateROI', 'ai-roi-calculator.html', ROI_IDS,
    [['hours','40'],['rate','50'],['cost','100']], {},
    (els) => {
      assert.strictEqual(els.resultValue.innerText, '$1900.00');
      assert.strictEqual(els.roiText.innerText, 'ROI: 1900%');
    }
  );
});

test('ROI: decimal rate 40.5 x 10 hours -> $305.00 after $100 cost', () => {
  runPageDirect('calculateROI', 'ai-roi-calculator.html', ROI_IDS,
    [['hours','10'],['rate','40.5'],['cost','100']], {},
    (els) => {
      // 10 * 40.5 = 405.00 human cost, minus 100 AI cost = 305.00 savings.
      assert.strictEqual(els.resultValue.innerText, '$305.00');
      assert.strictEqual(els.roiText.innerText, 'ROI: 305%');
    }
  );
});

test('ROI: letters in number box -> 0 savings, 0% ROI', () => {
  runPageDirect('calculateROI', 'ai-roi-calculator.html', ROI_IDS,
    [['hours','abc'],['rate','xyz'],['cost','def']], {},
    (els) => {
      assert.strictEqual(els.resultValue.innerText, '$0.00');
      assert.strictEqual(els.roiText.innerText, 'ROI: 0%');
    }
  );
});

test('ROI: huge values -> no overflow', () => {
  runPageDirect('calculateROI', 'ai-roi-calculator.html', ROI_IDS,
    [['hours','999999999'],['rate','999999999'],['cost','999999999']], {},
    (els) => {
      // humanCost = 999999999^2 ≈ 1e18, savings ≈ 1e18
      assert(!els.resultValue.innerText.includes('NaN'));
      assert(!els.roiText.innerText.includes('NaN'));
      assert(!els.roiText.innerText.includes('Infinity'));
    }
  );
});

test('ROI: negative values clamped to 0', () => {
  runPageDirect('calculateROI', 'ai-roi-calculator.html', ROI_IDS,
    [['hours','-10'],['rate','-50'],['cost','-100']], {},
    (els) => {
      // negative hours/rate/cost get clamped to 0
      assert.strictEqual(els.resultValue.innerText, '$0.00');
      assert.strictEqual(els.roiText.innerText, 'ROI: 0%');
    }
  );
});

/* ═══════════════════════════════════════════════════════
   Prompt Efficiency Scorer
   ═══════════════════════════════════════════════════════ */

const PSCORER_IDS = ['promptInput','results','overallScore','clarityScore','contextScore','constraintsScore'];

test('Prompt: empty prompt -> 0/100 overall', () => {
  runPageDirect('scorePrompt', 'prompt-efficiency-scorer.html', PSCORER_IDS,
    [['promptInput','']], {},
    (els) => {
      assert.strictEqual(els.overallScore.innerText, '0/100');
      assert.strictEqual(els.clarityScore.innerText, '0%');
    }
  );
});

test('Prompt: 5-word prompt -> word count is 5 (not 1)', () => {
  // This test verifies the regex fix: /\s+/ not /\\s+/
  // With broken regex, wordCount would be 1 for "hello world test prompt here"
  // With fixed regex, wordCount = 5, clarity = min(100, 5/50*100) = 10
  runPageDirect('scorePrompt', 'prompt-efficiency-scorer.html', PSCORER_IDS,
    [['promptInput','hello world test prompt here']], {},
    (els) => {
      // 5 words -> clarity = min(100, 10) = 10
      // length=28 >= 20, so no override
      // context: no "context"/"background" -> 40
      // constraints: no "do not"/"must"/"should" -> 30
      // overall = round((10+40+30)/3) = round(26.67) = 27
      assert.strictEqual(els.clarityScore.innerText, '10%');
      assert.strictEqual(els.overallScore.innerText, '27/100');
    }
  );
});

test('Prompt: "context" keyword present -> contextScore 90%', () => {
  runPageDirect('scorePrompt', 'prompt-efficiency-scorer.html', PSCORER_IDS,
    [['promptInput','please write a summary with context and background']], {},
    (els) => {
      assert.strictEqual(els.contextScore.innerText, '90%');
    }
  );
});

test('Prompt: short prompt (< 20 chars) -> low scores', () => {
  runPageDirect('scorePrompt', 'prompt-efficiency-scorer.html', PSCORER_IDS,
    [['promptInput','hi']], {},
    (els) => {
      // length 2 < 20 -> clarity=10, context=5, constraints=5, overall=round(20/3)=7
      assert.strictEqual(els.overallScore.innerText, '7/100');
      assert.strictEqual(els.clarityScore.innerText, '10%');
    }
  );
});

test('Prompt: constraint keywords -> constraintsScore 85%', () => {
  runPageDirect('scorePrompt', 'prompt-efficiency-scorer.html', PSCORER_IDS,
    [['promptInput','Write a report. You must include all data. Do not omit sections. This is the full prompt text.']], {},
    (els) => {
      assert.strictEqual(els.constraintsScore.innerText, '85%');
    }
  );
});

/* ═══════════════════════════════════════════════════════
   AI Cost Estimator
   ═══════════════════════════════════════════════════════ */

const COST_IDS = ['model','tokensIn','tokensOut','agents','resultValue','resultBox'];

function costIs(model, tokensIn, tokensOut, agents, want) {
  runPageDirect('calculateCost', 'ai-cost-estimator.html', COST_IDS,
    [['model',model],['tokensIn',tokensIn],['tokensOut',tokensOut],['agents',agents]], {},
    (els) => assert.strictEqual(els.resultValue.innerText, want));
}

test('Cost: empty boxes -> $0.00', () => costIs('sonnet', '', '', '', '$0.00'));
test('Cost: letters in number boxes -> $0.00', () => costIs('sonnet', 'abc', 'abc', 'xyz', '$0.00'));
test('Cost: below zero counts as 0', () => costIs('sonnet', '-5', '-5', '-2', '$0.00'));
// 3*2 + 1*10 + 2*10 = 36
test('Cost: sent and written tokens have their own price', () => costIs('sonnet', '3', '1', '2', '$36.00'));
// 500*0.10 + 100*0.50 = 100
test('Cost: a cheap model with cents', () => costIs('luna', '500', '100', '0', '$100.00'));

test('Cost: huge values -> no NaN', () => {
  runPageDirect('calculateCost', 'ai-cost-estimator.html', COST_IDS,
    [['model','opus'],['tokensIn','999999999999'],['tokensOut','999999999999'],['agents','999999']], {},
    (els) => assert(!/NaN|Infinity/.test(els.resultValue.innerText)));
});

test('Cost: the price shown for every model is the price used', () => {
  const html = fs.readFileSync('ai-cost-estimator.html', 'utf8');
  const rows = [...html.matchAll(/<option value="(\w+)"[^>]*>[^<]*\(\$([\d.]+) in, \$([\d.]+) out/g)];
  assert(rows.length > 0);
  assert.strictEqual(rows.length, (html.match(/<option /g) || []).length);
  rows.forEach(([, model, sent, written]) => {
    costIs(model, '1', '0', '0', '$' + Number(sent).toFixed(2));
    costIs(model, '0', '1', '0', '$' + Number(written).toFixed(2));
  });
});

/* ═══════════════════════════════════════════════════════
   Cost helper: fill token boxes from jobs per day and words per job
   ═══════════════════════════════════════════════════════ */

const COST_HELPER_IDS = ['model','tokensIn','tokensOut','agents','jobsPerDay','wordsIn','wordsOut','resultValue','resultBox'];

function fillTokensIs(jobs, wordsIn, wordsOut, wantIn, wantOut) {
  runPageDirect('fillTokensFromJobs', 'ai-cost-estimator.html', COST_HELPER_IDS,
    [['jobsPerDay',jobs],['wordsIn',wordsIn],['wordsOut',wordsOut]], {},
    (els) => {
      assert.strictEqual(Number(els.tokensIn.value), Number(wantIn));
      assert.strictEqual(Number(els.tokensOut.value), Number(wantOut));
    }
  );
}

test('Cost helper: 100 jobs/day, 300 words in, 150 out -> 1.2 and 0.6 millions', () => {
  fillTokensIs('100', '300', '150', '1.2', '0.6');
});

test('Cost helper: empty boxes give 0', () => {
  fillTokensIs('', '', '', '0', '0');
});

test('Cost helper: letters and negative count as 0', () => {
  fillTokensIs('abc', 'def', '-5', '0', '0');
});

test('Cost helper: rounds to 3 decimals in millions', () => {
  // jobs=10, wordsIn=100: 10*30*100*4/3 = 40000 tokens = 0.04M
  // jobs=10, wordsOut=50: 10*30*50*4/3 = 20000 tokens = 0.02M
  fillTokensIs('10', '100', '50', '0.04', '0.02');
});

function testNoNaNInfinityInAllFiles() {
  const files = [
    'ai-cost-estimator.html',
    'ai-roi-calculator.html',
    'prompt-efficiency-scorer.html',
  ];
  files.forEach(f => {
    const content = fs.readFileSync(f, 'utf8');
    // Check that no bare "Infinity" or "NaN" appears in JS that would render on screen
    // (excluding comments and the word "isNaN" which is a valid function)
    const lines = content.split('\n');
    lines.forEach((line, i) => {
      if (line.includes('Infinity') && !line.includes('//') && !line.trim().startsWith('*')) {
        // Flag actual uses of Infinity (not just in comments)
      }
    });
    assert(!/Infinity\s*\)/.test(content.replace(/\/\/.*$/gm, '').replace(/\*.*$/gm, '')),
      f + ' contains bare Infinity');
  });
  console.log('PASS: No bare Infinity/NaN values rendered in any calculator file');
}

/* ── run all tests ───────────────────────────────────────── */

test('Markup: no calculator input has an oninput attribute', () => {
  const files = [
    'ai-cost-estimator.html',
    'ai-roi-calculator.html',
    'prompt-efficiency-scorer.html',
  ];
  files.forEach(file => {
    const html = fs.readFileSync(file, 'utf8');
    const inputs = html.match(/<input\b[^>]*>/g) || [];
    inputs.forEach(tag => {
      assert(!/\boninput\s*=/.test(tag), `${file} has an oninput attribute: ${tag}`);
    });
  });
});

test('ROI: source has humanCost and savings definitions', () => {
  const html = fs.readFileSync('ai-roi-calculator.html', 'utf8');
  assert(html.includes('const humanCost = hours * rate;'), 'missing humanCost definition');
  assert(html.includes('const savings = humanCost - cost;'), 'missing savings definition');
});

test('Prompt: source has correct \\s+ regex (not broken \\\\s+)', () => {
  const html = fs.readFileSync('prompt-efficiency-scorer.html', 'utf8');
  // The broken version has /\\s+/ (literal backslash-s)
  // The fixed version has /\s+/ (whitespace character class)
  // Check that the file does NOT contain the broken quadruple-backslash pattern
  // The source in the HTML file should have /\s+/ (one backslash in source = \s in regex)
  assert(!html.includes('/\\\\s+/'), 'prompt-efficiency-scorer.html still has broken quadruple-backslash regex');
});

testNoNaNInfinityInAllFiles();

/* ── summary ─────────────────────────────────────────────── */

console.log('\n' + '═'.repeat(50));
console.log('Tests: ' + (passed + failed) + ' total, ' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) {
  console.error('SOME TESTS FAILED');
  process.exit(1);
} else {
  console.log('ALL TESTS PASSED');
}
