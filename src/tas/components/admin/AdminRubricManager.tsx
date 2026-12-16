/**
 * AdminRubricManager
 * Create, edit, and deactivate rubrics.
 *
 * A rubric has:
 *   - name (string)
 *   - criteria: [{ criterion, options: [{ name, marks }], feedbacks?: string[] }]
 *
 * The left panel is a full rubric form (name + dynamic criteria/options).
 * The right panel lists existing rubrics with edit/deactivate actions.
 */

import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Button, Badge, Spinner, Form, Alert,
} from '@openedx/paragon';
import {
  Add, ArrowBack, Close, Edit,
} from '@openedx/paragon/icons';
import { rubricsApi } from '../../services/api';
import type { Rubric, RubricCriterion, RubricOption } from '../../types';
import {
  normalizeFeedbacks,
  serializeFeedbacksForSave,
  splitPastedFeedbacks,
} from '../../utils/rubricFeedbackUtils';
import {
  hasInvalidCategoryMarks,
  validateCategoryMarks,
} from '../../utils/rubricMarksValidation';

interface Props {
  onBack: () => void;
}

let nextDraftKey = 0;

function withDraftKey<T extends object>(value: T) {
  nextDraftKey += 1;
  return { ...value, draftKey: nextDraftKey };
}

const createOption = () => withDraftKey({ name: '', marks: 0 });

function createCriterion(criterion: RubricCriterion) {
  return withDraftKey({
    criterion: criterion.criterion,
    options: criterion.options.map(withDraftKey),
    feedbacks: normalizeFeedbacks(criterion.feedbacks).map((text) => withDraftKey({ text })),
  });
}

function emptyForm() {
  return {
    name: '',
    criteria: [createCriterion({ criterion: '', options: [{ name: '', marks: 0 }] })],
  };
}

export const AdminRubricManager: React.FC<Props> = ({ onBack }) => {
  const qc = useQueryClient();
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['rubrics-all'],
    queryFn: () => rubricsApi.list(),
  });

  const saveMut = useMutation({
    mutationFn: (payload: { name: string; criteria: RubricCriterion[] }) => (editingId
      ? rubricsApi.update(editingId, payload)
      : rubricsApi.create(payload)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['rubrics-all'] });
      setForm(emptyForm());
      setEditingId(null);
      setError('');
    },
    onError: (e: any) => setError(e?.response?.data ? JSON.stringify(e.response.data) : e.message),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => rubricsApi.delete(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rubrics-all'] }),
  });

  // ── Criterion helpers ──────────────────────────────────────────────────────

  const setCriterionName = (ci: number, value: string) => setForm((prev) => {
    const criteria = prev.criteria.map((c, i) => (i === ci ? { ...c, criterion: value } : c));
    return { ...prev, criteria };
  });

  const addCriterion = () => {
    const criterion = createCriterion({ criterion: '', options: [{ name: '', marks: 0 }] });
    setForm((prev) => ({ ...prev, criteria: [...prev.criteria, criterion] }));
  };

  const removeCriterion = (ci: number) => setForm((prev) => ({
    ...prev,
    criteria: prev.criteria.filter((_, i) => i !== ci),
  }));

  // ── Option helpers ────────────────────────────────────────────────────────

  const setOptionField = (ci: number, oi: number, field: keyof RubricOption, value: string | number) => {
    setForm((prev) => {
      const criteria = prev.criteria.map((c, i) => {
        if (i !== ci) { return c; }
        const options = c.options.map((o, j) => (j === oi ? { ...o, [field]: value } : o));
        return { ...c, options };
      });
      return { ...prev, criteria };
    });
  };

  const addOption = (ci: number) => {
    const option = createOption();
    setForm((prev) => {
      const criteria = prev.criteria.map((c, i) => (i === ci ? { ...c, options: [...c.options, option] } : c));
      return { ...prev, criteria };
    });
  };

  const removeOption = (ci: number, oi: number) => setForm((prev) => {
    const criteria = prev.criteria.map((c, i) => {
      if (i !== ci) { return c; }
      return { ...c, options: c.options.filter((_, j) => j !== oi) };
    });
    return { ...prev, criteria };
  });

  // ── Feedbacks helpers (category-scoped, independent of options) ─────────

  const setFeedbackText = (ci: number, fi: number, value: string) => setForm((prev) => {
    const criteria = prev.criteria.map((c, i) => {
      if (i !== ci) { return c; }
      const feedbacks = c.feedbacks.map((fb, j) => (j === fi ? { ...fb, text: value } : fb));
      return { ...c, feedbacks };
    });
    return { ...prev, criteria };
  });

  const addFeedback = (ci: number) => {
    const feedback = withDraftKey({ text: '' });
    setForm((prev) => {
      const criteria = prev.criteria.map((c, i) => (
        i === ci ? { ...c, feedbacks: [...c.feedbacks, feedback] } : c
      ));
      return { ...prev, criteria };
    });
  };

  const removeFeedback = (ci: number, fi: number) => setForm((prev) => {
    const criteria = prev.criteria.map((c, i) => {
      if (i !== ci) { return c; }
      return { ...c, feedbacks: c.feedbacks.filter((_, j) => j !== fi) };
    });
    return { ...prev, criteria };
  });

  const handleFeedbackPaste = (ci: number, fi: number, pastedText: string) => {
    if (!/\r|\n/.test(pastedText)) {
      return false;
    }
    const lines = splitPastedFeedbacks(pastedText);
    if (lines.length === 0) {
      return true;
    }
    const [firstLine, ...additionalLines] = lines;
    const additionalFeedbacks = additionalLines.map((text) => withDraftKey({ text }));
    setForm((prev) => {
      const criteria = prev.criteria.map((c, i) => {
        if (i !== ci) { return c; }
        const feedbacks = [...c.feedbacks];
        feedbacks[fi] = { ...feedbacks[fi], text: firstLine };
        feedbacks.splice(fi + 1, 0, ...additionalFeedbacks);
        return { ...c, feedbacks };
      });
      return { ...prev, criteria };
    });
    return true;
  };

  // ── Submit ────────────────────────────────────────────────────────────────

  const handleSubmit = () => {
    if (!form.name.trim()) { setError('Rubric name is required.'); return; }
    for (const [ci, c] of form.criteria.entries()) {
      if (!c.criterion.trim()) { setError(`Category ${ci + 1} needs a name.`); return; }
      if (c.options.length === 0) { setError(`Category "${c.criterion}" needs at least one criterion.`); return; }
      for (const o of c.options) {
        if (!o.name.trim()) { setError(`All criteria in "${c.criterion}" need a name.`); return; }
      }
    }
    if (hasInvalidCategoryMarks(form.criteria)) {
      return;
    }
    setError('');
    const criteria = form.criteria.map((c) => ({
      criterion: c.criterion.trim(),
      options: c.options.map(({ draftKey, ...option }) => option),
      feedbacks: serializeFeedbacksForSave(c.feedbacks.map(({ text }) => text)),
    }));
    saveMut.mutate({ name: form.name.trim(), criteria });
  };

  const startEdit = (r: Rubric) => {
    setEditingId(r.id);
    setForm({
      name: r.name,
      criteria: r.criteria.map(createCriterion),
    });
    setError('');
  };

  const cancelEdit = () => {
    setEditingId(null);
    setForm(emptyForm());
    setError('');
  };

  const rubrics = useMemo(() => data?.results.map((rubric) => ({
    rubric,
    criteria: rubric.criteria.map(createCriterion),
  })) ?? [], [data]);
  const categoryMarksInvalid = hasInvalidCategoryMarks(form.criteria);
  const saveLabel = editingId ? 'Save Changes' : 'Create Rubric';

  return (
    <div className="d-flex flex-column">
      <div className="d-flex align-items-center mb-4 flex-wrap" style={{ gap: '0.5rem' }}>
        <Button variant="tertiary" size="sm" iconBefore={ArrowBack} onClick={onBack}>
          Templates
        </Button>
        <span className="text-muted">/</span>
        <h1 className="h3 mb-0">Rubrics</h1>
      </div>

      <div className="d-flex rounded border overflow-hidden bg-white" style={{ minHeight: '24rem' }}>
        {/* Left: form */}
        <div className="overflow-auto border-right p-4" style={{ width: 380, flexShrink: 0 }}>
          <h3 className="h6 mb-4">{editingId ? 'Edit Rubric' : 'New Rubric'}</h3>

          {error && <Alert variant="danger" className="mb-3 small">{error}</Alert>}

          <Form.Group controlId="rubric-name" className="mb-4">
            <Form.Label>Name <span className="text-danger">*</span></Form.Label>
            <Form.Control
              size="sm"
              value={form.name}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="e.g. Essay Rubric"
            />
          </Form.Group>

          <div className="mb-2 d-flex align-items-center justify-content-between">
            <span className="small font-weight-bold">Categories</span>
            <Button variant="tertiary" size="sm" iconBefore={Add} onClick={addCriterion}>
              Add Category
            </Button>
          </div>

          {form.criteria.map((criterion, ci) => {
            const marksValidation = validateCategoryMarks(criterion.options);

            return (
              <div
                key={criterion.draftKey}
                className="mb-3 p-3 rounded border"
                style={{ background: '#f8f9fa' }}
              >
                <div className="d-flex align-items-center mb-2" style={{ gap: '0.5rem' }}>
                  <Form.Control
                    size="sm"
                    value={criterion.criterion}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setCriterionName(ci, e.target.value)}
                    placeholder={`Category ${ci + 1} name`}
                    style={{ flex: 1 }}
                  />
                  {form.criteria.length > 1 && (
                  <Button
                    variant="tertiary"
                    size="sm"
                    iconBefore={Close}
                    onClick={() => removeCriterion(ci)}
                    className="text-danger"
                  >
                    {' '}
                  </Button>
                  )}
                </div>

                {/* Options */}
                <div className="mb-2">
                  {criterion.options.map((opt, oi) => (
                    <div key={opt.draftKey} className="d-flex align-items-center mb-1" style={{ gap: '0.4rem' }}>
                      <Form.Control
                        size="sm"
                        value={opt.name}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setOptionField(ci, oi, 'name', e.target.value)}
                        placeholder="Criteria label"
                        style={{ flex: 2 }}
                      />
                      <Form.Control
                        size="sm"
                        type="number"
                        min={0}
                        value={opt.marks}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setOptionField(ci, oi, 'marks', Number(e.target.value))}
                        placeholder="Marks"
                        style={{ flex: 1 }}
                      />
                      {criterion.options.length > 1 && (
                      <Button
                        variant="tertiary"
                        size="sm"
                        iconBefore={Close}
                        onClick={() => removeOption(ci, oi)}
                        className="text-muted"
                      >
                        {' '}
                      </Button>
                      )}
                    </div>
                  ))}
                </div>

                <div
                  className={`small mt-1 ${marksValidation.isValid ? 'text-success' : 'text-muted'}`}
                >
                  Category Total:
                  {' '}
                  {marksValidation.total}
                  {' '}
                  / 10
                </div>
                {marksValidation.error && (
                <div className="small text-danger mt-1">{marksValidation.error}</div>
                )}

                <Button variant="tertiary" size="sm" iconBefore={Add} onClick={() => addOption(ci)} className="mt-2">
                  <span style={{ fontSize: 12 }}>Add Criteria</span>
                </Button>

                <div className="border-top mt-3 pt-3">
                  <div className="mb-2">
                    <span className="small font-weight-bold">Feedback</span>
                  </div>

                  {criterion.feedbacks.map((fb, fi) => (
                    <div key={fb.draftKey} className="d-flex align-items-start mb-2" style={{ gap: '0.4rem' }}>
                      <Form.Control
                        as="textarea"
                        rows={2}
                        size="sm"
                        value={fb.text}
                        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
                          setFeedbackText(ci, fi, e.target.value);
                        }}
                        onPaste={(e: React.ClipboardEvent<HTMLTextAreaElement>) => {
                          const pasted = e.clipboardData.getData('text');
                          if (handleFeedbackPaste(ci, fi, pasted)) {
                            e.preventDefault();
                          }
                        }}
                        placeholder="Predefined feedback text"
                        style={{ flex: 1 }}
                      />
                      <Button
                        variant="tertiary"
                        size="sm"
                        iconBefore={Close}
                        onClick={() => removeFeedback(ci, fi)}
                        className="text-muted"
                      >
                        {' '}
                      </Button>
                    </div>
                  ))}

                  <Button variant="tertiary" size="sm" iconBefore={Add} onClick={() => addFeedback(ci)}>
                    <span style={{ fontSize: 12 }}>Add Feedback</span>
                  </Button>
                </div>
              </div>
            );
          })}

          <div className="d-flex mt-4" style={{ gap: '0.5rem' }}>
            <Button
              variant="primary"
              size="sm"
              iconBefore={editingId ? undefined : Add}
              onClick={handleSubmit}
              disabled={saveMut.isPending || categoryMarksInvalid}
            >
              {saveMut.isPending
                ? <Spinner animation="border" size="sm" screenReaderText="Saving" />
                : saveLabel}
            </Button>
            {editingId && (
              <Button variant="tertiary" size="sm" iconBefore={Close} onClick={cancelEdit}>
                {' '}
              </Button>
            )}
          </div>
        </div>

        {/* Right: list */}
        <div className="flex-grow-1 overflow-auto p-4">
          <h3 className="h6 mb-3">Existing Rubrics</h3>

          {isLoading && (
            <div className="d-flex justify-content-center py-5">
              <Spinner animation="border" variant="primary" screenReaderText="Loading" />
            </div>
          )}

          {!isLoading && rubrics.length === 0 && (
            <p className="text-muted small">No rubrics yet. Create one on the left.</p>
          )}

          <div className="d-flex flex-column" style={{ gap: '0.75rem' }}>
            {rubrics.map(({ rubric: r, criteria }) => (
              <div
                key={r.id}
                className="bg-white rounded border p-3"
                style={{ borderColor: editingId === r.id ? '#2563eb' : undefined }}
              >
                <div className="d-flex align-items-center mb-2">
                  <span className="font-weight-bold small flex-grow-1">{r.name}</span>
                  <Badge variant={r.is_active ? 'success' : 'light'} className="mr-2 small">
                    {r.is_active ? 'Active' : 'Inactive'}
                  </Badge>
                  <Button
                    variant="tertiary"
                    size="sm"
                    iconBefore={Edit}
                    onClick={() => startEdit(r)}
                    disabled={deleteMut.isPending}
                  >
                    {' '}
                  </Button>
                  <Button
                    variant="tertiary"
                    size="sm"
                    iconBefore={Close}
                    className="text-danger"
                    onClick={() => {
                      if (window.confirm(`Deactivate rubric "${r.name}"?`)) { deleteMut.mutate(r.id); }
                    }}
                    disabled={deleteMut.isPending || !r.is_active}
                  >
                    {' '}
                  </Button>
                </div>

                {criteria.map((c) => (
                  <div key={c.draftKey} className="mb-1" style={{ fontSize: 12 }}>
                    <span className="font-weight-bold text-muted">{c.criterion}: </span>
                    {c.options.map((o, oi) => (
                      <span key={o.draftKey} className="mr-2">
                        {o.name} <span className="text-muted">({o.marks} pts)</span>
                        {oi < c.options.length - 1 && ' · '}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
