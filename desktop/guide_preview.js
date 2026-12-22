// Runs only in the guide's inert frame. Use the real views without starting
// account refreshes, workers, DLL consent, or any action that saves settings.
(() => {
  const roles = Object.entries(characterData)
    .filter(([, role]) => TerminalPuzzle.terminalOf(role.knowledge)?.layout?.active_slots?.length)
    .slice(0, 6)
    .map(([name, role]) => ({
      character_id: role.id, name,
      board: TerminalPuzzle.terminalOf(role.knowledge).layout.active_slots.map(({row, column}) => [row, column])
    }));
  const sample = { ready: true, account_uid: '示例账号', items: [], characters: roles };

  function team(example) {
    userTeamTeamCount = 1;
    userTeamOwnedNames = new Set(example === 'empty' ? [] : Object.keys(characterData));
    userTeamInvestmentByCharacterId = {};
    userTeamPinnedCoreNames = [];
    userTeamExpandedInvestmentNames = new Set();
    userTeamGenerated = example === 'results';
    renderUserTeamRoute();
    const core = document.querySelector('[data-user-team-pin]')?.dataset.userTeamPin;
    if (example === 'details' && core) {
      userTeamExpandedInvestmentNames.add(core);
      renderUserTeamRoute();
      document.querySelector('[data-user-team-resonance]')?.closest('.user-team-roster-card')?.classList.add('guide-example-core');
    }
  }

  window.showGuideExample = (route, example) => {
    activateUserPanel(route === 'tools' ? 'team' : route);
    switch (route) {
      case 'team': team(example); break;
      case 'characters':
        userActiveTab = example;
        renderUserExperience(activeKnowledge);
        break;
      case 'arc-drives': renderUserArcDriveRoute(); break;
      case 'cassettes': renderUserSkyCurtainRoute(); break;
      case 'drive-blocks': renderUserDriverBlockRoute(); break;
      case 'vision': KekeVision.renderPreview(example); break;
      case 'inventory': KekeInventory.renderPreview(); break;
      case 'inventory-management': KekeInventoryManagement.renderPreview(); break;
      case 'role-build': KekeRoleBuildStandard.renderPreview(); break;
      case 'role-build-plus': KekeRoleBuild.renderPreview('plus', sample); break;
      case 'role-build-ultra': KekeRoleBuild.renderPreview('ultra', sample); break;
    }
    document.querySelector('.main-content').scrollTop = 0;
    document.querySelector('[aria-current="page"]')?.scrollIntoView({block:'nearest', behavior:'instant'});
  };
})();
