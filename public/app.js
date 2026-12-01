let lookupsCache = {};

// Перемикання розділів через верхнє горизонтальне меню
document.querySelectorAll('.top-nav-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.top-nav-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.section-view').forEach(s => s.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.target).classList.add('active');
  });
});

// Згортання та розгортання бокових панелей
function togglePanel(side) {
  const panel = document.getElementById(`${side}-panel`);
  const btn = document.getElementById(`toggle-${side}-panel`);
  const isCollapsed = panel.classList.toggle('collapsed');
  btn.classList.toggle('active-state', !isCollapsed);
}

document.getElementById('toggle-left-panel').addEventListener('click', () => togglePanel('left'));
document.getElementById('toggle-right-panel').addEventListener('click', () => togglePanel('right'));

async function loadAll() {
  await Promise.all([
    loadStats(),
    loadLookups(),
    loadVehicles(),
    loadSales(),
    loadTestDrives(),
    loadClients(),
    loadReport('brands')
  ]);
}

async function loadStats() {
  const res = await fetch('/api/stats');
  const d = await res.json();
  const total = Number(d.total_vehicles) || 0;
  const avail = Number(d.available_vehicles) || 0;
  const ratio = total > 0 ? Math.round((avail / total) * 100) : 0;

  document.getElementById('stat-total').textContent = total;
  document.getElementById('stat-available').textContent = avail;
  document.getElementById('stat-sales').textContent = d.total_sales;
  document.getElementById('stat-revenue').textContent = '$' + Number(d.total_revenue).toLocaleString('en-US');
  document.getElementById('stat-clients').textContent = d.total_clients;
  document.getElementById('stat-testdrives').textContent = d.planned_test_drives;
  document.getElementById('stat-ratio').textContent = ratio + '%';
  document.getElementById('stat-ratio-bar').style.width = ratio + '%';
}

async function loadLookups() {
  const res = await fetch('/api/lookups');
  lookupsCache = await res.json();

  const brandFilter = document.getElementById('filter-brand');
  brandFilter.innerHTML = '<option value="">Усі марки</option>' +
    lookupsCache.brands.map(b => `<option value="${b.brand_id}">${b.name}</option>`).join('');

  document.getElementById('v-model').innerHTML =
    lookupsCache.models.map(m => `<option value="${m.model_id}">${m.full_model}</option>`).join('');

  const availOpts = lookupsCache.availableVehicles.map(v =>
    `<option value="${v.vehicle_id}" data-price="${v.price}">${v.label}</option>`
  ).join('');
  document.getElementById('s-vehicle').innerHTML = availOpts;
  document.getElementById('td-vehicle').innerHTML = availOpts;

  if (lookupsCache.availableVehicles.length > 0) {
    document.getElementById('s-price').value = lookupsCache.availableVehicles[0].price;
  }

  const clientOpts = lookupsCache.clients.map(c =>
    `<option value="${c.client_id}">${c.full_name} (${c.tax_id})</option>`
  ).join('');
  document.getElementById('s-client').innerHTML = clientOpts;
  document.getElementById('td-client').innerHTML = clientOpts;

  const empOpts = lookupsCache.employees.map(e =>
    `<option value="${e.employee_id}">${e.full_name} — ${e.position}</option>`
  ).join('');
  document.getElementById('s-employee').innerHTML = empOpts;
  document.getElementById('td-employee').innerHTML = empOpts;
}

document.getElementById('s-vehicle').addEventListener('change', (e) => {
  const opt = e.target.selectedOptions[0];
  if (opt && opt.dataset.price) {
    document.getElementById('s-price').value = opt.dataset.price;
  }
});

async function loadVehicles() {
  const search = document.getElementById('search-vehicles').value;
  const brand_id = document.getElementById('filter-brand').value;
  const status = document.getElementById('filter-status').value;

  const params = new URLSearchParams();
  if (search) params.append('search', search);
  if (brand_id) params.append('brand_id', brand_id);
  if (status) params.append('status', status);

  const res = await fetch('/api/vehicles?' + params.toString());
  const rows = await res.json();

  const tbody = document.getElementById('vehicles-tbody');
  tbody.innerHTML = rows.map(v => {
    const statusClass = v.status === 'В наявності' ? 'status-available'
      : v.status === 'Заброньовано' ? 'status-reserved' : 'status-sold';
    return `
      <tr>
        <td><span class="vin-code">${v.vin}</span></td>
        <td>
          <div class="fw-semibold">${v.brand} ${v.model}</div>
          <div class="text-muted-custom">${v.generation || ''} / ${v.body_type}</div>
        </td>
        <td>
          <div>${v.fuel_type}, ${v.transmission}</div>
          <div class="text-muted-custom">${v.engine_power_hp} к.с. / ${v.mileage_km} км</div>
        </td>
        <td>
          <div>${v.manufacture_year} р.</div>
          <div class="text-muted-custom">${v.color}</div>
        </td>
        <td class="fw-bold">$${Number(v.price).toLocaleString('en-US')}</td>
        <td><span class="status-tag ${statusClass}">${v.status}</span></td>
        <td class="text-end">
          <button class="btn-sq btn-sq-danger" onclick="deleteVehicle(${v.vehicle_id})">Видалити</button>
        </td>
      </tr>
    `;
  }).join('');
}

async function deleteVehicle(id) {
  if (!confirm('Видалити цей автомобіль зі складу?')) return;
  const res = await fetch(`/api/vehicles/${id}`, { method: 'DELETE' });
  if (!res.ok) {
    const err = await res.json();
    alert(err.error);
    return;
  }
  loadAll();
}

async function loadSales() {
  const res = await fetch('/api/sales');
  const rows = await res.json();
  document.getElementById('sales-tbody').innerHTML = rows.map(s => `
    <tr>
      <td class="fw-semibold">${s.contract_number}</td>
      <td>${s.sale_date.slice(0, 10)}</td>
      <td>
        <div>${s.car_name}</div>
        <div class="text-muted-custom">${s.vin}</div>
      </td>
      <td>${s.client_name}</td>
      <td>${s.employee_name}</td>
      <td><span class="status-tag status-sold">${s.payment_method}</span></td>
      <td class="fw-bold">$${Number(s.final_price).toLocaleString('en-US')}</td>
    </tr>
  `).join('');
}

async function loadTestDrives() {
  const res = await fetch('/api/test-drives');
  const rows = await res.json();
  document.getElementById('testdrives-tbody').innerHTML = rows.map(td => {
    const statusClass = td.status === 'Заплановано' ? 'status-reserved'
      : td.status === 'Проведено' ? 'status-available' : 'status-sold';
    const dt = td.scheduled_at.replace('T', ' ').slice(0, 16);
    return `
      <tr>
        <td>${dt}</td>
        <td>
          <div class="fw-semibold">${td.car_name}</div>
          <div class="text-muted-custom">${td.vin}</div>
        </td>
        <td>
          <div>${td.client_name}</div>
          <div class="text-muted-custom">${td.client_phone}</div>
        </td>
        <td>${td.employee_name}</td>
        <td>${td.notes || '—'}</td>
        <td><span class="status-tag ${statusClass}">${td.status}</span></td>
        <td class="text-end">
          ${td.status === 'Заплановано'
            ? `<button class="btn-sq btn-sq-sm me-1" onclick="updateTD(${td.test_drive_id}, 'Проведено')">Проведено</button>
               <button class="btn-sq btn-sq-danger" onclick="updateTD(${td.test_drive_id}, 'Скасовано')">Скасувати</button>`
            : '—'}
        </td>
      </tr>
    `;
  }).join('');
}

async function updateTD(id, status) {
  await fetch(`/api/test-drives/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status })
  });
  loadAll();
}

async function loadClients() {
  const res = await fetch('/api/clients');
  const rows = await res.json();
  document.getElementById('clients-tbody').innerHTML = rows.map(c => `
    <tr>
      <td class="fw-semibold">${c.full_name}</td>
      <td>${c.tax_id}</td>
      <td>${c.phone}</td>
      <td>${c.email || '—'}</td>
      <td>${c.address}</td>
      <td><span class="status-tag status-available">${c.purchases_count}</span></td>
    </tr>
  `).join('');
}

async function loadReport(type) {
  document.querySelectorAll('#tab-reports .btn-sq').forEach(b => b.classList.remove('active-state'));
  document.getElementById(`btn-rep-${type}`).classList.add('active-state');

  const res = await fetch(`/api/reports/${type}`);
  const rows = await res.json();
  const thead = document.getElementById('report-thead');
  const tbody = document.getElementById('report-tbody');

  if (rows.length === 0) {
    thead.innerHTML = '';
    tbody.innerHTML = '<tr><td class="text-center text-muted-custom">Дані відсутні</td></tr>';
    return;
  }

  const keys = Object.keys(rows[0]);
  thead.innerHTML = '<tr>' + keys.map(k => `<th>${k}</th>`).join('') + '</tr>';
  tbody.innerHTML = rows.map(r =>
    '<tr>' + keys.map(k => `<td>${r[k]}</td>`).join('') + '</tr>'
  ).join('');
}

// Обробка форм
document.getElementById('formAddVehicle').addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await fetch('/api/vehicles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model_id: document.getElementById('v-model').value,
      vin: document.getElementById('v-vin').value,
      manufacture_year: document.getElementById('v-year').value,
      color: document.getElementById('v-color').value,
      mileage_km: document.getElementById('v-mileage').value,
      price: document.getElementById('v-price').value
    })
  });
  if (!res.ok) return alert((await res.json()).error);
  bootstrap.Modal.getInstance(document.getElementById('modalAddVehicle')).hide();
  e.target.reset();
  loadAll();
});

document.getElementById('formAddSale').addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await fetch('/api/sales', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contract_number: document.getElementById('s-contract').value,
      vehicle_id: document.getElementById('s-vehicle').value,
      client_id: document.getElementById('s-client').value,
      employee_id: document.getElementById('s-employee').value,
      final_price: document.getElementById('s-price').value,
      payment_method: document.getElementById('s-payment').value,
      warranty_months: document.getElementById('s-warranty').value
    })
  });
  if (!res.ok) return alert((await res.json()).error);
  bootstrap.Modal.getInstance(document.getElementById('modalAddSale')).hide();
  e.target.reset();
  loadAll();
});

document.getElementById('formAddTestDrive').addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await fetch('/api/test-drives', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      vehicle_id: document.getElementById('td-vehicle').value,
      client_id: document.getElementById('td-client').value,
      employee_id: document.getElementById('td-employee').value,
      scheduled_at: document.getElementById('td-date').value,
      notes: document.getElementById('td-notes').value
    })
  });
  if (!res.ok) return alert((await res.json()).error);
  bootstrap.Modal.getInstance(document.getElementById('modalAddTestDrive')).hide();
  e.target.reset();
  loadAll();
});

document.getElementById('formAddClient').addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await fetch('/api/clients', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      full_name: document.getElementById('c-name').value,
      tax_id: document.getElementById('c-tax').value,
      phone: document.getElementById('c-phone').value,
      email: document.getElementById('c-email').value,
      address: document.getElementById('c-address').value
    })
  });
  if (!res.ok) return alert((await res.json()).error);
  bootstrap.Modal.getInstance(document.getElementById('modalAddClient')).hide();
  e.target.reset();
  loadAll();
});

document.getElementById('search-vehicles').addEventListener('input', loadVehicles);
document.getElementById('filter-brand').addEventListener('change', loadVehicles);
document.getElementById('filter-status').addEventListener('change', loadVehicles);

loadAll();