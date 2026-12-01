import { db, toObjectId } from "./db.service.js"
import { httpError } from "../errors.js"

function favoritoPublico(favorito, receta) {
    return {
        // Se conserva _id para no romper el contrato actual del frontend.
        // Ahora identifica a la receta dentro del array embebido.
        _id: favorito.recetaId.toString(),
        usuarioEmail: favorito.usuarioEmail,
        recetaId: favorito.recetaId,
        fechaCreacion: favorito.fechaCreacion,
        receta
    }
}

export async function getFavoritos(usuario) {
    const usuarioDB = await db.collection("usuarios").findOne(
        { email: usuario.email },
        { projection: { email: 1, favoritos: 1 } }
    )
    if (!usuarioDB?.favoritos?.length) return []

    const favoritosOrdenados = [...usuarioDB.favoritos].sort(
        (a, b) => new Date(b.fechaCreacion) - new Date(a.fechaCreacion)
    )
    const ids = favoritosOrdenados.map((favorito) => favorito.recetaId)
    const recetas = await db.collection("recetas")
        .find({ _id: { $in: ids }, eliminado: { $ne: true } })
        .toArray()
    const recetasPorId = new Map(recetas.map((receta) => [receta._id.toString(), receta]))

    return favoritosOrdenados
        .map((favorito) => {
            const receta = recetasPorId.get(favorito.recetaId.toString())
            return receta ? favoritoPublico({ ...favorito, usuarioEmail: usuario.email }, receta) : null
        })
        .filter(Boolean)
}

export async function saveFavorito(recetaId, usuario) {
    const _id = toObjectId(recetaId)
    if (!_id) throw httpError(400, "El id de la receta no es valido")
    const receta = await db.collection("recetas").findOne({ _id, eliminado: { $ne: true } })
    if (!receta) throw httpError(404, "Receta no encontrada")

    const usuarioDB = await db.collection("usuarios").findOne({ email: usuario.email })
    if (!usuarioDB) throw httpError(404, "Usuario no encontrado")

    const existente = (usuarioDB.favoritos ?? []).find(
        (favorito) => favorito.recetaId.toString() === _id.toString()
    )
    if (existente) return favoritoPublico({ ...existente, usuarioEmail: usuario.email }, receta)

    const favorito = {
        recetaId: _id,
        fechaCreacion: new Date().toISOString()
    }
    const resultado = await db.collection("usuarios").updateOne(
        { email: usuario.email, "favoritos.recetaId": { $ne: _id } },
        { $push: { favoritos: favorito } }
    )
    if (resultado.modifiedCount === 0) {
        const actualizado = await db.collection("usuarios").findOne({ email: usuario.email })
        const guardado = actualizado?.favoritos?.find(
            (item) => item.recetaId.toString() === _id.toString()
        )
        if (guardado) return favoritoPublico({ ...guardado, usuarioEmail: usuario.email }, receta)
        throw httpError(503, "No se pudo guardar el favorito")
    }
    return favoritoPublico({ ...favorito, usuarioEmail: usuario.email }, receta)
}

export async function deleteFavorito(id, usuario) {
    const _id = toObjectId(id)
    if (!_id) return null
    const usuarioDB = await db.collection("usuarios").findOne({ email: usuario.email })
    if (!usuarioDB) return null
    const favorito = (usuarioDB.favoritos ?? []).find(
        (item) => item.recetaId.toString() === _id.toString()
    )
    if (!favorito) return null

    await db.collection("usuarios").updateOne(
        { email: usuario.email },
        { $pull: { favoritos: { recetaId: _id } } }
    )
    return { ...favorito, usuarioEmail: usuario.email }
}
