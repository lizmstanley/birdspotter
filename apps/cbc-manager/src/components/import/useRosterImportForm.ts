import { useMemo, useState } from 'react';
import type { AreaOption, ImportOptions } from '../../db/pgliteDb';
import { isAudubonExport, mapAudubonRows } from '../../services/audubonImport';
import {
  buildRows,
  checkRows,
  countUnreadableTimes,
  distinctValues,
  NO_VALUE_CHOICES,
  type ColumnMapping,
  type ValueMap,
  type ValueMaps,
} from '../../services/importPreview';
import { guessMapping } from './workbook';

const EMPTY_MAPPING: ColumnMapping = {
  nameCol: '',
  emailCol: '',
  areaCol: '',
  rsvpCol: '',
  typeCol: '',
  noteCol: '',
  availabilityCol: '',
  fromCol: '',
  toCol: '',
  travelCol: '',
};

/** The value map each mapped column's choices go to. */
const VALUE_MAP_OF: Partial<Record<keyof ColumnMapping, keyof ValueMaps>> = {
  rsvpCol: 'rsvp',
  typeCol: 'type',
  availabilityCol: 'availability',
  travelCol: 'travel',
};

export type RosterImportForm = ReturnType<typeof useRosterImportForm>;

export function useRosterImportForm(areas: AreaOption[]) {
  const [fileName, setFileName] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [mapping, setMapping] = useState<ColumnMapping>(EMPTY_MAPPING);
  const [values, setValues] = useState<ValueMaps>(NO_VALUE_CHOICES);
  const [isAudubon, setIsAudubon] = useState(false);
  const [defaultRsvp, setDefaultRsvp] = useState('');
  const [isCurrentList, setIsCurrentList] = useState(false);

  function startFile(name: string) {
    setFileName(name);
    setHeaders([]);
    setRawRows([]);
  }

  function loadRows(parsed: Record<string, unknown>[]) {
    const cols = parsed.length > 0 ? Object.keys(parsed[0]) : [];
    setHeaders(cols);
    setIsAudubon(isAudubonExport(cols));
    setRawRows(parsed);
    setValues(NO_VALUE_CHOICES);
    setDefaultRsvp('');
    setIsCurrentList(false);
    setMapping(guessMapping(cols));
  }

  function chooseMapping(key: keyof ColumnMapping, value: string) {
    setMapping((m) => ({ ...m, [key]: value }));
    const valueMap = VALUE_MAP_OF[key];
    if (valueMap) setValues((v) => ({ ...v, [valueMap]: {} }));
  }

  function chooseValues(kind: keyof ValueMaps, map: ValueMap) {
    setValues((v) => ({ ...v, [kind]: map }));
  }

  const mappedRows = useMemo(
    () => (isAudubon ? mapAudubonRows(rawRows) : buildRows(rawRows, mapping, values)),
    [isAudubon, rawRows, mapping, values]
  );
  const unreadableTimes = useMemo(
    () => (isAudubon ? 0 : countUnreadableTimes(rawRows, mapping)),
    [isAudubon, rawRows, mapping]
  );
  const check = useMemo(
    () =>
      checkRows(
        mappedRows,
        areas.map((a) => a.code)
      ),
    [mappedRows, areas]
  );
  const rsvpDistinct = useMemo(
    () => (isAudubon ? [] : distinctValues(rawRows, mapping.rsvpCol)),
    [isAudubon, rawRows, mapping.rsvpCol]
  );
  const typeDistinct = useMemo(
    () => (isAudubon ? [] : distinctValues(rawRows, mapping.typeCol)),
    [isAudubon, rawRows, mapping.typeCol]
  );
  const availabilityDistinct = useMemo(
    () => (isAudubon ? [] : distinctValues(rawRows, mapping.availabilityCol)),
    [isAudubon, rawRows, mapping.availabilityCol]
  );
  const travelDistinct = useMemo(
    () => (isAudubon ? [] : distinctValues(rawRows, mapping.travelCol)),
    [isAudubon, rawRows, mapping.travelCol]
  );

  const needsDefaultRsvp = !isAudubon && !mapping.rsvpCol;

  /** @returns why the import cannot run yet, or null when it can. */
  function blockingProblem(): string | null {
    if (!isAudubon && !mapping.emailCol) return 'Please select an Email column first.';
    if (needsDefaultRsvp && !defaultRsvp) return 'Choose an RSVP for people new to this season first.';
    return null;
  }

  function importOptions(): ImportOptions {
    // An Audubon list adds people and marks who is on it. It never changes what the compiler recorded.
    return isAudubon
      ? { defaultRsvp: 'no_response', updateExisting: false, isCurrentList: false }
      : { defaultRsvp: defaultRsvp || undefined, updateExisting: true, isCurrentList };
  }

  return {
    fileName,
    headers,
    rawRows,
    mapping,
    values,
    chooseValues,
    isAudubon,
    defaultRsvp,
    setDefaultRsvp,
    isCurrentList,
    setIsCurrentList,
    startFile,
    loadRows,
    chooseMapping,
    mappedRows,
    check,
    rsvpDistinct,
    typeDistinct,
    availabilityDistinct,
    travelDistinct,
    unreadableTimes,
    needsDefaultRsvp,
    blockingProblem,
    importOptions,
  };
}
