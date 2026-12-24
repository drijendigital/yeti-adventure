export function chooseSkier(game,scene,Skier) {
  const riders = new Map();
  const buttons = document.querySelectorAll('[data-rider]');
  function select(name) {
    if (!riders.has(name)) riders.set(name,new Skier(scene,name));
    game.sk = riders.get(name);
    for (const rider of riders.values()) rider.group.visible = rider.scarf.visible = rider === game.sk;
    for (const b of buttons) b.setAttribute('aria-pressed',String(b.dataset.rider === name));
  }
  let saved;
  try { saved = localStorage.getItem('yeti.rider'); } catch {}
  select(['Rishi','Jaydeep'].includes(saved) ? saved : 'Drijen');
  for (const b of buttons) b.onclick = () => {
    select(b.dataset.rider);
    try { localStorage.setItem('yeti.rider',b.dataset.rider); } catch {}
  };
}
