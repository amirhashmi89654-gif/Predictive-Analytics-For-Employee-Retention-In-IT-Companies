(function(){
  const API_BASE = '/api';
  const LS_KEY = 'it_retention_employees_v2';
  const sample = [
    {id:1,name:'Aisha Khan',role:'Frontend Developer',department:'Engineering',joined:'2021-02-12',rating:4},
    {id:2,name:'Rohit Sen',role:'Backend Developer',department:'Engineering',joined:'2019-06-04',rating:3},
    {id:3,name:'Maya Iqbal',role:'HR Manager',department:'HR',joined:'2018-11-20',rating:5},
    {id:4,name:'Deepak Rao',role:'DevOps Engineer',department:'Infrastructure',joined:'2020-08-15',rating:2},
    {id:5,name:'Lina Das',role:'QA Engineer',department:'QA',joined:'2022-01-10',rating:4}
  ];

  // DOM
  const tbody = document.getElementById('tbody');
  const totalEl = document.getElementById('total');
  const atriskEl = document.getElementById('atrisk');
  const search = document.getElementById('search');
  const filter = document.getElementById('filter');
  const sort = document.getElementById('sort');
  const modal = document.getElementById('modal');
  const addBtn = document.getElementById('addBtn');
  const cancelBtn = document.getElementById('cancel');
  const modalTitle = document.getElementById('modalTitle');
  const nameIn = document.getElementById('name');
  const roleIn = document.getElementById('role');
  const deptIn = document.getElementById('department');
  const joinedIn = document.getElementById('joined');
  const ratingIn = document.getElementById('rating');
  const exportBtn = document.getElementById('export');
  const importBtn = document.getElementById('importBtn');
  const importFile = document.getElementById('importFile');
  const clearStorage = document.getElementById('clearStorage');
  const closeModal = document.getElementById('closeModal');
  const empForm = document.getElementById('employeeForm');
  const deptChart = document.getElementById('deptChart');

  let employees = [];
  let editingId = null;
  let backendAvailable = false;

  async function initialize(){
    try{
      const res = await fetch(API_BASE + '/employees', {cache:'no-store'});
      if(res.ok){
        employees = await res.json();
        backendAvailable = true;
      } else {
        throw new Error('API returned non-OK');
      }
    }catch(e){
      console.warn('Backend not available, using localStorage', e);
      const raw = localStorage.getItem(LS_KEY);
      employees = raw ? JSON.parse(raw) : sample.slice();
      localStorage.setItem(LS_KEY, JSON.stringify(employees));
    }
    render();
  }

  async function createEmployeeServer(emp){
    const res = await fetch(API_BASE + '/employees', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(emp)});
    return res.ok;
  }
  async function updateEmployeeServer(id, emp){
    const res = await fetch(API_BASE + '/employees/' + id, {method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify(emp)});
    return res.ok;
  }
  async function deleteEmployeeServer(id){
    const res = await fetch(API_BASE + '/employees/' + id, {method:'DELETE'});
    return res.ok;
  }

  function render(){
    const q = (search.value||'').trim().toLowerCase();
    const dept = filter.value;
    let list = employees.slice();
    if(q) list = list.filter(e=> (e.name+e.role+e.department).toLowerCase().includes(q));
    if(dept) list = list.filter(e=> e.department === dept);

    const s = sort.value;
    if(s==='joined_desc') list.sort((a,b)=> new Date(b.joined)-new Date(a.joined));
    if(s==='joined_asc') list.sort((a,b)=> new Date(a.joined)-new Date(b.joined));
    if(s==='rating_desc') list.sort((a,b)=> b.rating-a.rating);
    if(s==='rating_asc') list.sort((a,b)=> a.rating-b.rating);

    tbody.innerHTML='';
    for(const e of list){
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${escape(e.name)}</td>
        <td>${escape(e.role)}</td>
        <td>${escape(e.department)}</td>
        <td>${e.joined}</td>
        <td>${e.rating}</td>
        <td>${e.rating<=2?'<span class="pill risk">High</span>':'<span class="pill safe">Low</span>'}</td>
        <td class="actions">
          <button class="btn" data-id="${e.id}" data-action="edit">Edit</button>
          <button class="btn" data-id="${e.id}" data-action="delete">Delete</button>
        </td>
      `;
      tbody.appendChild(tr);
    }
    totalEl.textContent = employees.length;
    atriskEl.textContent = employees.filter(e=> e.rating<=2).length;
    populateFilterOptions();
    drawChart();
  }

  function escape(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function populateFilterOptions(){
    const depts = Array.from(new Set(employees.map(e=>e.department))).sort();
    const current = filter.value;
    filter.innerHTML = '<option value="">All Departments</option>' + depts.map(d=>`<option value="${d}" ${d===current? 'selected':''}>${d}</option>`).join('');
  }

  addBtn.addEventListener('click', ()=> openModal());
  closeModal.addEventListener('click', ()=> closeModalFn());
  cancelBtn.addEventListener('click', ()=> closeModalFn());
  search.addEventListener('input', debounce(render,220));
  filter.addEventListener('change', render);
  sort.addEventListener('change', render);

  tbody.addEventListener('click',(ev)=>{
    const btn = ev.target.closest('button'); if(!btn) return;
    const id = Number(btn.dataset.id);
    if(btn.dataset.action==='edit') openModal(id);
    if(btn.dataset.action==='delete') { if(confirm('Delete employee?')){ 
      if(backendAvailable){ deleteEmployeeServer(id).then(ok=>{ if(ok){ employees = employees.filter(x=>x.id!==id); render(); } else alert('Delete failed'); }); }
      else { employees = employees.filter(x=>x.id!==id); localStorage.setItem(LS_KEY, JSON.stringify(employees)); render(); }
    } }
  });

  empForm.addEventListener('submit',(ev)=>{
    ev.preventDefault();
    const name = nameIn.value.trim(); if(!name) return alert('Name required');
    const role = roleIn.value.trim(); const department = deptIn.value.trim()||'General'; const joined = joinedIn.value||new Date().toISOString().slice(0,10); const rating = Number(ratingIn.value)||3;
    if(editingId){
      if(backendAvailable){
        updateEmployeeServer(editingId, {name,role,department,joined,rating}).then(ok=>{ if(ok){ employees = employees.map(x=> x.id===editingId? {...x,name,role,department,joined,rating}:x); render(); closeModalFn(); } else alert('Update failed'); });
      } else {
        employees = employees.map(x=> x.id===editingId? {...x,name,role,department,joined,rating}:x);
        localStorage.setItem(LS_KEY, JSON.stringify(employees));
        render(); closeModalFn();
      }
    } else {
      if(backendAvailable){
        createEmployeeServer({name,role,department,joined,rating}).then(ok=>{ if(ok){ initialize(); closeModalFn(); } else alert('Create failed'); });
      } else {
        const id = (employees.reduce((a,b)=>Math.max(a,b.id),0)||0)+1;
        employees.push({id,name,role,department,joined,rating});
        localStorage.setItem(LS_KEY, JSON.stringify(employees));
        render(); closeModalFn();
      }
    }
  });

  exportBtn.addEventListener('click', ()=>{
    const blob = new Blob([JSON.stringify(employees, null, 2)],{type:'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href=url; a.download='employees.json'; a.click(); URL.revokeObjectURL(url);
  });
  importBtn.addEventListener('click', ()=> importFile.click());
  importFile.addEventListener('change', async(ev)=>{ const f = ev.target.files[0]; if(!f) return; const txt = await f.text(); try{ const data = JSON.parse(txt); if(Array.isArray(data)){ 
      if(backendAvailable){ alert('Import to backend is not implemented in UI. Consider using API or MySQL import.'); }
      else { employees = data; localStorage.setItem(LS_KEY, JSON.stringify(employees)); render(); alert('Imported'); }
    } else alert('Invalid file'); }catch(e){ alert('Invalid JSON'); } });

  clearStorage.addEventListener('click', ()=>{ if(confirm('Reset sample data?')){ localStorage.removeItem(LS_KEY); employees = sample.slice(); localStorage.setItem(LS_KEY, JSON.stringify(employees)); render(); } });

  function openModal(id){ editingId = id||null; modal.setAttribute('aria-hidden','false'); if(id){ modalTitle.textContent='Edit Employee'; const e = employees.find(x=>x.id===id); nameIn.value=e.name; roleIn.value=e.role; deptIn.value=e.department; joinedIn.value=e.joined; ratingIn.value=e.rating; }
  else{ modalTitle.textContent='Add Employee'; empForm.reset(); ratingIn.value=3; joinedIn.value=''; }
}
  function closeModalFn(){ modal.setAttribute('aria-hidden','true'); editingId = null; }

  const ctx = deptChart.getContext('2d');
  function drawChart(){
    const byDept = {};
    employees.forEach(e=> byDept[e.department] = (byDept[e.department]||0)+1);
    const labels = Object.keys(byDept);
    const values = labels.map(l=>byDept[l]);
    const w = deptChart.width = deptChart.clientWidth; const h = deptChart.height = deptChart.clientHeight; ctx.clearRect(0,0,w,h);
    if(!labels.length) return;
    const max = Math.max(...values);
    const pad = 14; const gw = (w - pad*2) / labels.length; const barW = Math.min(48, gw*0.6);
    labels.forEach((lab,i)=>{
      const val = values[i]; const x = pad + i*gw + (gw-barW)/2; const barH = ((h-30) * (val/max));
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x, h-24-barH, barW, barH);
      ctx.fillStyle = '#e6eef6'; ctx.textAlign='center'; ctx.font='12px sans-serif'; ctx.fillText(lab, x+barW/2, h-6);
      ctx.fillText(val, x+barW/2, h-28-barH);
    });
  }

  function debounce(fn,ms){ let t; return (...a)=>{ clearTimeout(t); t=setTimeout(()=>fn(...a),ms); }; }
  window.addEventListener('resize', debounce(drawChart,200));

  initialize();
})();
