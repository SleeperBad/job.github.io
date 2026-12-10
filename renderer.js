'use strict';

const BETA = 0.15; // Скорость выведения алкоголя, ‰ в час.
const ETHANOL_DENSITY = 0.789; // Плотность этанола, г/мл.
const BRAC_CONVERSION = 2.1; // BAC (‰) / BRAC_CONVERSION = BrAC (мг/л).
const BRAC_LIMIT = 0.16; // Легальный порог в РФ, мг/л в выдыхаемом воздухе.
const BAC_LIMIT = BRAC_LIMIT * BRAC_CONVERSION; // ~0.336‰ в крови.

const DISTRIBUTION_R = {
  male: 0.68,
  female: 0.55
};

/**
 * Рассчитывает текущую концентрацию алкоголя в крови по формуле Видмарка.
 *
 * @param {'male'|'female'} gender Пол.
 * @param {number} weight Вес в кг.
 * @param {Array<{volume: number, abv: number}>} drinks Напитки: объём в мл, крепость в %.
 * @param {number} hours Время с момента первого напитка в часах.
 * @returns {number} BAC в ‰, ограниченный снизу нулём.
 */
function calculateBAC(gender, weight, drinks, hours) {
  const r = gender === 'male' ? DISTRIBUTION_R.male : DISTRIBUTION_R.female;
  const beta = BETA;
  const safeDrinks = Array.isArray(drinks) ? drinks : [];

  const A = safeDrinks.reduce((sum, d) => {
    const volume = Number(d.volume) || 0;
    const abv = Number(d.abv) || 0;
    return sum + (volume * abv / 100 * ETHANOL_DENSITY);
  }, 0);

  const bac = (A / (r * weight)) - (beta * hours);
  return Math.max(Number.isFinite(bac) ? bac : 0, 0);
}

/**
 * Переводит BAC (‰) в BrAC (мг/л выдыхаемого воздуха).
 */
function calculateBrAC(gender, weight, drinks, hours) {
  return calculateBAC(gender, weight, drinks, hours) / BRAC_CONVERSION;
}

/**
 * Возвращает оставшееся время до BAC ≤ 0 в часах.
 */
function calculateRemainingHours(gender, weight, drinks, hours) {
  return calculateBAC(gender, weight, drinks, hours) / BETA;
}

/**
 * Форматирует длительность в часах как «X ч Y мин».
 * Вывод округляется вверх до ближайшей минуты.
 */
function formatDuration(remainingHours) {
  const parsedHours = Number(remainingHours);
  const safeHours = Number.isFinite(parsedHours) ? Math.max(0, parsedHours) : 0;
  const totalMinutes = Math.ceil(safeHours * 60 - 1e-9);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours} ч ${minutes} мин`;
}

function formatFixed(value, digits = 2) {
  return Number(value).toFixed(digits);
}

function init() {
  const form = document.getElementById('calc-form');
  const drinksList = document.getElementById('drinks-list');
  const addDrinkButton = document.getElementById('add-drink');
  const resetButton = document.getElementById('reset-btn');

  const weightInput = document.getElementById('weight');
  const hoursInput = document.getElementById('hours');

  const bacValue = document.getElementById('bac-value');
  const bracValue = document.getElementById('brac-value');
  const timeRemaining = document.getElementById('time-remaining');
  const statusEl = document.getElementById('status');
  const thresholdInfo = document.getElementById('threshold-info');
  const validationMessage = document.getElementById('validation-message');

  if (!form || !drinksList || !addDrinkButton || !resetButton || !weightInput || !hoursInput ||
      !bacValue || !bracValue || !timeRemaining || !statusEl || !thresholdInfo || !validationMessage) {
    return;
  }

  function addDrinkRow() {
    const row = document.createElement('div');
    row.className = 'drink-row';

    row.innerHTML = `
      <label class="field">
        <span>Объём, мл</span>
        <input
          class="drink-volume"
          type="number"
          min="0"
          step="any"
          inputmode="decimal"
          placeholder="500"
          required
        >
      </label>
      <label class="field">
        <span>Крепость, %</span>
        <input
          class="drink-abv"
          type="number"
          min="0"
          max="100"
          step="0.1"
          inputmode="decimal"
          placeholder="4.5"
          required
        >
      </label>
      <button
        type="button"
        class="btn-icon remove-drink"
        aria-label="Удалить напиток"
        title="Удалить напиток"
      >×</button>
    `;

    drinksList.appendChild(row);
    return row;
  }

  function readRawValue(input) {
    return input.value.trim();
  }

  function readNumber(input) {
    return Number(readRawValue(input));
  }

  function isBadNumberInput(input) {
    return Boolean(input.validity && input.validity.badInput);
  }

  function validateForm() {
    const errors = [];

    const weightRaw = readRawValue(weightInput);
    if (!weightRaw || isBadNumberInput(weightInput)) {
      errors.push('Укажите вес.');
    } else {
      const weight = Number(weightRaw);
      if (!Number.isFinite(weight)) {
        errors.push('Вес должен быть числом.');
      } else if (weight <= 0) {
        errors.push('Вес должен быть положительным числом.');
      }
    }

    const hoursRaw = readRawValue(hoursInput);
    if (!hoursRaw || isBadNumberInput(hoursInput)) {
      errors.push('Укажите время с момента первого напитка.');
    } else {
      const hours = Number(hoursRaw);
      if (!Number.isFinite(hours)) {
        errors.push('Время должно быть числом.');
      } else if (hours < 0) {
        errors.push('Время не может быть отрицательным.');
      }
    }

    const drinkRows = Array.from(drinksList.querySelectorAll('.drink-row'));
    if (drinkRows.length === 0) {
      errors.push('Добавьте хотя бы один напиток.');
    }

    drinkRows.forEach((row, index) => {
      const number = index + 1;
      const volumeInput = row.querySelector('.drink-volume');
      const abvInput = row.querySelector('.drink-abv');
      if (!volumeInput || !abvInput) return;

      const volumeRaw = readRawValue(volumeInput);
      if (!volumeRaw || isBadNumberInput(volumeInput)) {
        errors.push(`Напиток ${number}: укажите объём.`);
      } else {
        const volume = Number(volumeRaw);
        if (!Number.isFinite(volume)) {
          errors.push(`Напиток ${number}: объём должен быть числом.`);
        } else if (volume < 0) {
          errors.push(`Напиток ${number}: объём не может быть отрицательным.`);
        }
      }

      const abvRaw = readRawValue(abvInput);
      if (!abvRaw || isBadNumberInput(abvInput)) {
        errors.push(`Напиток ${number}: укажите крепость.`);
      } else {
        const abv = Number(abvRaw);
        if (!Number.isFinite(abv)) {
          errors.push(`Напиток ${number}: крепость должна быть числом.`);
        } else if (abv < 0) {
          errors.push(`Напиток ${number}: крепость не может быть отрицательной.`);
        } else if (abv > 100) {
          errors.push(`Напиток ${number}: крепость не может превышать 100 %.`);
        }
      }
    });

    return errors;
  }

  function collectDrinks() {
    return Array.from(drinksList.querySelectorAll('.drink-row')).map((row) => {
      const volumeInput = row.querySelector('.drink-volume');
      const abvInput = row.querySelector('.drink-abv');
      return {
        volume: readNumber(volumeInput),
        abv: readNumber(abvInput)
      };
    });
  }

  function getGender() {
    const checked = form.querySelector('input[name="gender"]:checked');
    return checked && checked.value === 'female' ? 'female' : 'male';
  }

  function renderInvalid(errors) {
    bacValue.textContent = '—';
    bracValue.textContent = '—';
    timeRemaining.textContent = '—';
    statusEl.className = 'status status-neutral';
    statusEl.textContent = 'Проверьте данные';
    thresholdInfo.textContent =
      `Легальный порог РФ: ${formatFixed(BRAC_LIMIT)} мг/л в выдыхаемом воздухе ` +
      `(~${BAC_LIMIT.toFixed(3)}‰ в крови).`;
    validationMessage.textContent = errors.join(' ');
  }

  function renderValid(bac, brac, canDrive, remainingHours, errors = []) {
    bacValue.textContent = formatFixed(bac);
    bracValue.textContent = formatFixed(brac);
    timeRemaining.textContent = formatDuration(remainingHours);
    statusEl.className = `status ${canDrive ? 'status-ok' : 'status-danger'}`;
    statusEl.textContent = canDrive ? 'Можно за руль' : 'Нельзя за руль';
    thresholdInfo.textContent =
      `Легальный порог РФ: ${formatFixed(BRAC_LIMIT)} мг/л в выдыхаемом воздухе ` +
      `(~${BAC_LIMIT.toFixed(3)}‰ в крови). Текущее значение: ${formatFixed(brac)} мг/л.`;
    validationMessage.textContent = errors.join(' ');
  }

  function recalculate() {
    const errors = validateForm();
    if (errors.length > 0) {
      renderInvalid(errors);
      return;
    }

    const gender = getGender();
    const weight = readNumber(weightInput);
    const hours = readNumber(hoursInput);
    const drinks = collectDrinks();

    const bac = calculateBAC(gender, weight, drinks, hours);
    const brac = calculateBrAC(gender, weight, drinks, hours);
    const canDrive = brac <= BRAC_LIMIT;
    const remainingHours = calculateRemainingHours(gender, weight, drinks, hours);

    renderValid(bac, brac, canDrive, remainingHours);
  }

  addDrinkButton.addEventListener('click', () => {
    addDrinkRow();
    recalculate();
  });

  drinksList.addEventListener('click', (event) => {
    const removeButton = event.target.closest('.remove-drink');
    if (!removeButton) return;

    const row = removeButton.closest('.drink-row');
    if (row) {
      row.remove();
      recalculate();
    }
  });

  form.addEventListener('input', recalculate);
  form.addEventListener('change', recalculate);

  resetButton.addEventListener('click', () => {
    form.reset();
    drinksList.replaceChildren();
    addDrinkRow();
    recalculate();
  });

  addDrinkRow();
  recalculate();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    BETA,
    ETHANOL_DENSITY,
    BRAC_CONVERSION,
    BRAC_LIMIT,
    BAC_LIMIT,
    calculateBAC,
    calculateBrAC,
    calculateRemainingHours,
    formatDuration,
    formatFixed
  };
}
