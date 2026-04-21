export const OVERVIEW_INSPECTOR_CHAT_PROMPT_SCRIPT = String.raw`
    function buildChatPrompt() {
      var t = tweakTarget;
      if (!t) return '';
      var diff = [];
      for (var k in t.current) {
        if (String(t.current[k]) !== String(t.initial[k])) {
          diff.push('  - ' + k + ': ' + t.initial[k] + ' → ' + t.current[k]);
        }
      }
      if (diff.length === 0) return 'No style changes to apply.';
      var info = t.info;
      var descParts = ['<' + info.tag + '>'];
      if (info.id) descParts.push('#' + info.id);
      if (info.classes && info.classes.length) descParts.push('.' + info.classes.join('.'));
      var textHint = info.text ? ' with text "' + info.text.slice(0, 60) + '"' : '';
      return [
        'Apply these style changes to the ' + descParts.join('') + textHint +
          ' element in board "' + info.board + '":',
        diff.join('\n'),
        '',
        'Update boards/' + info.board + '.jsx — replace inline style literals or refactor to tokens where sensible.',
      ].join('\n');
    }
`;
