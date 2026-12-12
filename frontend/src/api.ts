export type Utterance = {id: number; timestamp: string; speaker: string; text: string}
export type Draft = {title: string; date: string | null; kind: string; utterances: Utterance[]}
export type Cited = {id: number; text: string; sources: number[]}
export const decisionStates = ['已决定', '提议', '讨论中', '否决', '被替代'] as const
export const taskStates = ['待确认', '待开始', '进行中', '已完成'] as const
export type Decision = Cited & {status: typeof decisionStates[number]}
export type Task = Cited & {status: typeof taskStates[number]; owner: string | null; due: string | null; deadline: string | null; commitment: string; risks: string[]}
export type Meeting = Draft & {id: string; result: null | {summary: string; mode: string; topics: Cited[]; decisions: Decision[]; tasks: Task[]}}
export const apiRoot = '/api/v1'

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const multipart = body instanceof FormData
  const response = await fetch(apiRoot + path, {
    method,
    headers: body && !multipart ? {'Content-Type':'application/json'} : undefined,
    body: body === undefined ? undefined : multipart ? body : JSON.stringify(body),
  })
  const data = await response.json()
  if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : '提交失败，请检查输入。')
  return data
}
