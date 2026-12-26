import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'

const mockUsersCollection = {
    authWithPassword: vi.fn(),
    create: vi.fn(),
    authRefresh: vi.fn(),
    update: vi.fn(),
    requestPasswordReset: vi.fn(),
    confirmPasswordReset: vi.fn(),
}

const mockReplaysCollection = {
    getFullList: vi.fn(),
    getList: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
}

const mockListeners = []

vi.mock('../../src/services/pbClient', () => {
    const authStore = {
        record: null,
        isValid: false,
        onChange(cb) {
            mockListeners.push(cb)
            return () => {}
        },
        clear() {
            authStore.record = null
            authStore.isValid = false
            mockListeners.forEach((cb) => cb('', null))
        },
    }
    const pb = {
        authStore,
        collection(name) {
            if (name === 'users') return mockUsersCollection
            if (name === 'replays') return mockReplaysCollection
            throw new Error(`Unexpected collection ${name}`)
        },
        files: {
            getURL(record, filename) {
                return `/api/files/replays/${record.id}/${filename}`
            },
        },
    }
    return { pb, default: pb }
})

import { pb } from '../../src/services/pbClient'
import { useAuthStore } from '../../src/stores/auth'
import {
    computeReplayHash,
    fetchUserReplays,
    saveReplayToDb,
    deleteReplayFromDb,
    mapRecordToReplay,
} from '../../src/services/replayStorageService'
import AuthView from '../../src/views/AuthView.vue'

function makeAuthRouter() {
    return createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/', component: { template: '<div>Home</div>' } },
            { path: '/login', component: AuthView, props: { mode: 'login' } },
            {
                path: '/register',
                component: AuthView,
                props: { mode: 'register' },
            },
        ],
    })
}

describe('Auth Store, AuthView, and Replay DB Storage', () => {
    beforeEach(() => {
        setActivePinia(createPinia())
        pb.authStore.clear()
        vi.clearAllMocks()
    })

    it('registers a user with email and password, logs them in automatically, and supports logout', async () => {
        const fakeUser = { id: 'usr_123', email: 'player@example.com' }
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
            ok: true,
            status: 200,
            json: async () => fakeUser,
        })
        mockUsersCollection.authWithPassword.mockImplementation(async () => {
            pb.authStore.record = fakeUser
            pb.authStore.isValid = true
            return { token: 'tok', record: fakeUser }
        })

        const authStore = useAuthStore()
        expect(authStore.isAuthenticated).toBe(false)

        await authStore.register({
            email: 'player@example.com',
            password: 'password123',
            passwordConfirm: 'password123',
        })

        expect(fetchSpy).toHaveBeenCalledWith(
            '/api/auth/register',
            expect.objectContaining({
                method: 'POST',
            })
        )
        expect(mockUsersCollection.authWithPassword).toHaveBeenCalledWith(
            'player@example.com',
            'password123'
        )
        expect(authStore.isAuthenticated).toBe(true)
        expect(authStore.displayName).toBe('player@example.com')
        fetchSpy.mockRestore()

        authStore.logout()
        expect(authStore.isAuthenticated).toBe(false)
        expect(authStore.user).toBeNull()
    })

    it('saves, fetches, and deletes replays in PocketBase DB', async () => {
        const parsed = {
            id: 'test.SC2Replay-98745-2026-01-01T00:00:00.000Z',
            filename: 'test.SC2Replay',
            mapName: 'Old Sun Temple LE',
            expansion: 'LotV',
            releaseString: '5.0.17.98745',
            build: 98745,
            gameType: '1v1',
            category: 'Ladder',
            region: 'US',
            durationSeconds: 600,
            lengthText: '10:00',
            date: '2026-01-01T00:00:00.000Z',
            dateDay: '2026-01-01',
            players: [{ pid: 1, name: 'MLT', raceShort: 'T', result: 'Win' }],
            eventCounts: { total: 100, game: 80, tracker: 15, message: 5 },
            messages: [],
        }

        const fakeRecord = {
            id: 'rep_1',
            replayKey: parsed.id,
            filename: 'test.SC2Replay',
            replayFile: 'test_abc123.SC2Replay',
            mapName: 'Old Sun Temple LE',
            parsedData: parsed,
        }

        mockReplaysCollection.getList.mockResolvedValue({ items: [] })
        mockReplaysCollection.create.mockResolvedValue(fakeRecord)
        mockReplaysCollection.getFullList.mockResolvedValue([fakeRecord])
        mockReplaysCollection.delete.mockResolvedValue(true)

        const buf = new Uint8Array(64)
        const view = new DataView(buf.buffer)
        buf.set([0x4d, 0x50, 0x51, 0x1a], 0) // MPQ\x1a
        view.setUint32(4, 32, true) // headerSize
        view.setUint32(8, 64, true) // archiveSize
        view.setUint32(16, 32, true) // hashTableOffset
        view.setUint32(20, 48, true) // blockTableOffset
        view.setUint32(24, 1, true) // hashTableEntries
        view.setUint32(28, 1, true) // blockTableEntries
        const expectedHash = await computeReplayHash(buf)
        expect(expectedHash).toMatch(/^[0-9a-f]{24,}$/)

        const fakeFile = new File([buf], 'test.SC2Replay', {
            type: 'application/octet-stream',
        })
        const result = await saveReplayToDb({
            userId: 'usr_123',
            file: fakeFile,
            buffer: buf,
            parsed,
        })

        expect(mockReplaysCollection.getList).toHaveBeenCalledTimes(1)
        expect(mockReplaysCollection.create).toHaveBeenCalledTimes(1)
        const formDataArg = mockReplaysCollection.create.mock.calls[0][0]
        expect(formDataArg instanceof FormData).toBe(true)
        expect(formDataArg.get('user')).toBe('usr_123')
        expect(formDataArg.get('hash')).toBe(expectedHash)
        expect(formDataArg.get('mapName')).toBe('Old Sun Temple LE')
        expect(result.duplicate).toBe(false)
        expect(result.replay.dbId).toBe('rep_1')
        expect(result.replay.downloadUrl).toBe(
            '/api/files/replays/rep_1/test_abc123.SC2Replay'
        )

        // Duplicate check skips create when existing record is found
        mockReplaysCollection.getList.mockResolvedValueOnce({
            items: [{ ...fakeRecord, hash: expectedHash }],
        })
        const dupResult = await saveReplayToDb({
            userId: 'usr_123',
            file: fakeFile,
            buffer: buf,
            parsed,
        })
        expect(dupResult.duplicate).toBe(true)
        expect(dupResult.replay.hash).toBe(expectedHash)
        expect(mockReplaysCollection.create).toHaveBeenCalledTimes(1)

        const fetched = await fetchUserReplays()
        expect(fetched).toHaveLength(1)
        expect(fetched[0].mapName).toBe('Old Sun Temple LE')

        await deleteReplayFromDb('rep_1')
        expect(mockReplaysCollection.delete).toHaveBeenCalledWith('rep_1')
    })

    it('maps legacy stringified parsedData cleanly', () => {
        const mapped = mapRecordToReplay({
            id: 'rep_2',
            replayKey: 'k2',
            filename: 'match.SC2Replay',
            parsedData: JSON.stringify({
                mapName: 'Fear and Faith LE',
                players: [],
            }),
        })
        expect(mapped.dbId).toBe('rep_2')
        expect(mapped.mapName).toBe('Fear and Faith LE')
    })

    it('submits AuthView login form with email and redirects to /', async () => {
        const fakeUser = { id: 'usr_123', email: 'player@example.com' }
        mockUsersCollection.authWithPassword.mockImplementation(async () => {
            pb.authStore.record = fakeUser
            pb.authStore.isValid = true
            return { token: 'tok', record: fakeUser }
        })

        const router = makeAuthRouter()
        await router.push('/login')
        await router.isReady()

        const wrapper = mount(AuthView, {
            props: { mode: 'login' },
            global: { plugins: [router] },
        })

        await wrapper.find('#auth-email').setValue('player@example.com')
        await wrapper.find('#auth-password').setValue('password123')
        await wrapper.find('form').trigger('submit')
        await flushPromises()

        expect(mockUsersCollection.authWithPassword).toHaveBeenCalledWith(
            'player@example.com',
            'password123'
        )
        expect(router.currentRoute.value.path).toBe('/')
    })

    it('parses replay buffers via parseReplayInBackground', async () => {
        const fs = await import('node:fs')
        const path = await import('node:path')
        const { parseReplayInBackground } =
            await import('../../src/services/replayWorkerClient')
        const buf = fs.readFileSync(
            path.resolve(
                process.cwd(),
                'pb_public/replays/Old Sun Temple LE (2).SC2Replay'
            )
        )
        const parsed = await parseReplayInBackground(
            buf,
            'Old Sun Temple LE (2).SC2Replay'
        )
        expect(parsed.mapName).toBe('Old Sun Temple LE')
        expect(parsed.players.length).toBe(2)
    })

    it('renders Turnstile widget on AuthView when turnstileSiteKey is configured and requires token', async () => {
        const { useConfigStore } = await import('../../src/stores/config')
        const configStore = useConfigStore()
        configStore.turnstileSiteKey = '0x4AAAAAAATestKey'

        let capturedCallback = null
        window.turnstile = {
            render: vi.fn((_el, opts) => {
                capturedCallback = opts.callback
                return 'wid_1'
            }),
            reset: vi.fn(),
            remove: vi.fn(),
        }

        const fakeUser = { id: 'usr_123', email: 'player@example.com' }
        mockUsersCollection.authWithPassword.mockImplementation(async () => {
            pb.authStore.record = fakeUser
            pb.authStore.isValid = true
            return { token: 'tok', record: fakeUser }
        })

        const router = makeAuthRouter()
        await router.push('/login')
        await router.isReady()

        const wrapper = mount(AuthView, {
            props: { mode: 'login' },
            global: { plugins: [router] },
        })
        await flushPromises()

        expect(wrapper.find('.cf-turnstile').exists()).toBe(true)
        expect(window.turnstile.render).toHaveBeenCalled()

        await wrapper.find('#auth-email').setValue('player@example.com')
        await wrapper.find('#auth-password').setValue('password123')
        await wrapper.find('form').trigger('submit')
        await flushPromises()

        expect(wrapper.text()).toContain(
            'Please complete the Turnstile security check.'
        )
        expect(mockUsersCollection.authWithPassword).not.toHaveBeenCalled()

        capturedCallback('cf_tok_123')
        await wrapper.find('form').trigger('submit')
        await flushPromises()

        expect(mockUsersCollection.authWithPassword).toHaveBeenCalledWith(
            'player@example.com',
            'password123',
            {
                headers: { 'X-Turnstile-Token': 'cf_tok_123' },
            }
        )
        expect(router.currentRoute.value.path).toBe('/')
        delete window.turnstile
    })

    it('supports password reset request and confirmation on AuthView (/login)', async () => {
        const { useConfigStore } = await import('../../src/stores/config')
        const configStore = useConfigStore()
        configStore.turnstileSiteKey = ''

        mockUsersCollection.requestPasswordReset.mockResolvedValue(true)
        mockUsersCollection.confirmPasswordReset.mockResolvedValue(true)

        const router = makeAuthRouter()
        await router.push('/login')
        await router.isReady()

        const wrapper = mount(AuthView, {
            props: { mode: 'login' },
            global: { plugins: [router] },
        })
        await flushPromises()

        // Click "Forgot password?"
        const forgotBtn = wrapper
            .findAll('button')
            .find((b) => b.text().includes('Forgot password?'))
        expect(forgotBtn).toBeTruthy()
        await forgotBtn.trigger('click')
        await flushPromises()

        expect(wrapper.text()).toContain('Reset your password')
        await wrapper.find('#auth-email').setValue('player@example.com')
        await wrapper.find('form').trigger('submit')
        await flushPromises()

        expect(mockUsersCollection.requestPasswordReset).toHaveBeenCalledWith(
            'player@example.com'
        )
        expect(wrapper.text()).toContain('a password reset link has been sent')

        // Switch to "Enter reset token"
        const enterTokenBtn = wrapper
            .findAll('button')
            .find((b) => b.text().includes('Enter reset token'))
        await enterTokenBtn.trigger('click')
        await flushPromises()

        expect(wrapper.text()).toContain('Set a new password')
        await wrapper.find('#reset-token').setValue('tok_reset_123')
        await wrapper.find('#auth-password').setValue('newpassword123')
        await wrapper.find('#auth-password-confirm').setValue('newpassword123')
        await wrapper.find('form').trigger('submit')
        await flushPromises()

        expect(mockUsersCollection.confirmPasswordReset).toHaveBeenCalledWith(
            'tok_reset_123',
            'newpassword123',
            'newpassword123'
        )
        expect(wrapper.text()).toContain('Your password has been reset.')
        expect(wrapper.text()).toContain('Welcome back')
    })

    it('validates and submits change password form in AccountSettingsView', async () => {
        const AccountSettingsView = (
            await import('../../src/views/AccountSettingsView.vue')
        ).default
        const fakeUser = { id: 'usr_123', email: 'player@example.com' }
        pb.authStore.record = fakeUser
        pb.authStore.isValid = true
        mockListeners.forEach((cb) => cb('tok', fakeUser))

        mockUsersCollection.update.mockResolvedValue({ ...fakeUser })
        mockUsersCollection.authWithPassword.mockResolvedValue({
            token: 'new_tok',
            record: fakeUser,
        })
        mockReplaysCollection.getFullList.mockResolvedValue([])

        const router = makeAuthRouter()
        await router.push('/')
        await router.isReady()

        const wrapper = mount(AccountSettingsView, {
            global: { plugins: [router] },
        })
        await flushPromises()

        await wrapper.find('#current-password').setValue('oldpass123')
        await wrapper.find('#new-password').setValue('newpass123')
        await wrapper.find('#confirm-new-password').setValue('mismatch123')
        await wrapper.find('form').trigger('submit')
        await flushPromises()

        expect(wrapper.text()).toContain('New passwords do not match.')
        expect(mockUsersCollection.update).not.toHaveBeenCalled()

        await wrapper.find('#confirm-new-password').setValue('newpass123')
        await wrapper.find('form').trigger('submit')
        await flushPromises()

        expect(mockUsersCollection.update).toHaveBeenCalledWith('usr_123', {
            oldPassword: 'oldpass123',
            password: 'newpass123',
            passwordConfirm: 'newpass123',
        })
        expect(mockUsersCollection.authWithPassword).toHaveBeenCalledWith(
            'player@example.com',
            'newpass123'
        )
        expect(wrapper.text()).toContain('Your password has been updated.')
    })

    it('strips ephemeral downloadUrl and record metadata in updateReplayParsedData and persists display preferences', async () => {
        const { updateReplayParsedData } =
            await import('../../src/services/replayStorageService')
        mockReplaysCollection.update.mockResolvedValue({
            id: 'rep_1',
            replayKey: 'old-sun-temple-98745-abc',
            parsedData: {
                id: 'old-sun-temple-98745-abc',
                mapName: 'Old Sun Temple LE',
                players: [{ name: 'MLT' }],
            },
        })

        await updateReplayParsedData('rep_1', {
            id: 'rep_1',
            dbId: 'rep_1',
            replayKey: 'old-sun-temple-98745-abc',
            replayFile: 'file.SC2Replay',
            downloadUrl:
                'http://localhost:8090/api/files/replays/rep_1/file.SC2Replay?token=secret_jwt',
            mapName: 'Old Sun Temple LE',
            players: [{ name: 'MLT' }],
        })

        expect(mockReplaysCollection.update).toHaveBeenCalledTimes(1)
        const [, updateBody] = mockReplaysCollection.update.mock.calls[0]
        const savedParsed = JSON.parse(updateBody.parsedData)
        expect(savedParsed.downloadUrl).toBeUndefined()
        expect(savedParsed.dbId).toBeUndefined()
        expect(savedParsed.replayFile).toBeUndefined()
        expect(savedParsed.replayKey).toBeUndefined()
        expect(savedParsed.id).toBe('old-sun-temple-98745-abc')

        const AccountSettingsView = (
            await import('../../src/views/AccountSettingsView.vue')
        ).default
        const fakeUser = { id: 'usr_123', email: 'player@example.com' }
        pb.authStore.record = fakeUser
        pb.authStore.isValid = true
        mockListeners.forEach((cb) => cb('tok', fakeUser))
        mockUsersCollection.update.mockResolvedValue({ ...fakeUser })
        mockReplaysCollection.getFullList.mockResolvedValue([])

        const router = makeAuthRouter()
        await router.push('/')
        await router.isReady()

        const wrapper = mount(AccountSettingsView, {
            global: { plugins: [router] },
        })
        await flushPromises()

        const selects = wrapper.findAll('select')
        await selects[0].setValue('No')
        await selects[1].setValue('(GMT +0:00) UTC')
        const saveBtn = wrapper
            .findAll('button')
            .find((b) => b.text().includes('Save Preferences'))
        await saveBtn.trigger('click')
        await flushPromises()

        expect(mockUsersCollection.update).toHaveBeenCalledWith(
            'usr_123',
            expect.objectContaining({
                accountPreferences: expect.objectContaining({
                    publicAccount: 'No',
                    timezone: '(GMT +0:00) UTC',
                }),
            })
        )
        expect(wrapper.text()).toContain('Saved display preferences.')
    })

    it('fetches shared cross-account replays from /api/replays/library and marks them non-deletable', async () => {
        const { fetchUserReplays } =
            await import('../../src/services/replayStorageService')
        pb.authStore.token = 'jwt_user_1'
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
            ok: true,
            status: 200,
            json: async () => ({
                items: [
                    {
                        id: 'rep_own',
                        replayKey: 'k1',
                        replayFile: 'own.SC2Replay',
                        isShared: false,
                        canDelete: true,
                        parsedData: {
                            mapName: 'Old Sun Temple LE',
                            players: [
                                { name: 'MLT', toonHandle: '1-S2-1-20439053' },
                            ],
                        },
                    },
                    {
                        id: 'rep_shared',
                        replayKey: 'k2',
                        replayFile: '',
                        isShared: true,
                        canDelete: false,
                        parsedData: {
                            mapName: 'Fear and Faith LE',
                            players: [
                                { name: 'MLT', toonHandle: '1-S2-1-20439053' },
                            ],
                        },
                    },
                ],
            }),
        })

        const list = await fetchUserReplays()
        expect(fetchSpy).toHaveBeenCalledWith(
            '/api/replays/library?summary=1',
            expect.objectContaining({
                headers: { Authorization: 'Bearer jwt_user_1' },
            })
        )
        expect(list).toHaveLength(2)
        expect(list[0].isShared).toBe(false)
        expect(list[0].canDelete).toBe(true)
        expect(list[1].isShared).toBe(true)
        expect(list[1].canDelete).toBe(false)
        expect(list[1].downloadUrl).toBeNull()

        fetchSpy.mockRestore()
        delete pb.authStore.token
    })
})
